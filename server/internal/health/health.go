// Package health serves GET /healthz (F-10): PostgreSQL, Redis, the workers
// and the scheduler, answered in under a second.
package health

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/polcortadellas/AREA/server/internal/httpjson"
)

const (
	timeout = 800 * time.Millisecond
	// Each consumer blocks at most 1s in XREADGROUP, and since Redis 7.2 idle
	// counts from the last attempted read, so a live worker stays far below this.
	freshConsumer = 10 * time.Second
)

var errSkipped = errors.New("its dependency is down")

type Checker struct {
	Pool  *pgxpool.Pool
	Redis *redis.Client
	// Stream, Group and LockKey are the ones the workers and the scheduler use.
	Stream  string
	Group   string
	LockKey int64
}

type result struct {
	name string
	err  error
}

func (c Checker) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), timeout)
	defer cancel()

	// Buffered so a check still running after the deadline never blocks.
	results := make(chan result, 4)
	go func() {
		err := c.Pool.Ping(ctx)
		results <- result{"postgres", err}
		if err == nil {
			err = c.scheduler(ctx)
		} else {
			err = errSkipped
		}
		results <- result{"scheduler", err}
	}()
	go func() {
		err := c.Redis.Ping(ctx).Err()
		results <- result{"redis", err}
		if err == nil {
			err = c.workers(ctx)
		} else {
			err = errSkipped
		}
		results <- result{"workers", err}
	}()

	checks := map[string]string{"postgres": "timeout", "scheduler": "timeout", "redis": "timeout", "workers": "timeout"}
collect:
	for range len(checks) {
		select {
		case res := <-results:
			checks[res.name] = state(res)
		case <-ctx.Done():
			break collect
		}
	}
	// go-redis retries a refused dial for longer than the budget, so a stopped
	// Redis usually ends here as a timeout, its dependent check is then skipped.
	for dep, check := range map[string]string{"postgres": "scheduler", "redis": "workers"} {
		if checks[dep] == "timeout" {
			checks[check] = "skipped"
		}
	}
	healthy := true
	for _, s := range checks {
		healthy = healthy && s == "ok"
	}

	w.Header().Set("Cache-Control", "no-store")
	if !healthy {
		httpjson.Write(w, http.StatusServiceUnavailable, map[string]any{"status": "unavailable", "checks": checks})
		return
	}
	httpjson.Write(w, http.StatusOK, map[string]any{"status": "ok", "checks": checks})
}

// state keeps error details in the log, the route is public.
func state(res result) string {
	switch {
	case res.err == nil:
		return "ok"
	case errors.Is(res.err, errSkipped):
		return "skipped"
	default:
		slog.Warn("healthz: check failed", "check", res.name, "err", res.err)
		return "down"
	}
}

// workers is up when any consumer read recently: one busy on a long run does
// not read, and consumers of stopped workers stay listed with a growing idle.
func (c Checker) workers(ctx context.Context) error {
	consumers, err := c.Redis.XInfoConsumers(ctx, c.Stream, c.Group).Result()
	if err != nil {
		return err
	}
	for _, consumer := range consumers {
		if consumer.Idle < freshConsumer {
			return nil
		}
	}
	return errors.New("no consumer read the stream in the last 10s")
}

// scheduler is up when some session holds its advisory lock. A bigint key is
// stored split in pg_locks: high half in classid, low half in objid, objsubid 1.
func (c Checker) scheduler(ctx context.Context) error {
	var held bool
	err := c.Pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM pg_locks
			WHERE locktype = 'advisory' AND granted AND objsubid = 1
			  AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
			  AND classid = (($1::bigint >> 32) & 4294967295)::oid
			  AND objid = ($1::bigint & 4294967295)::oid)`, c.LockKey).Scan(&held)
	if err != nil {
		return err
	}
	if !held {
		return errors.New("no scheduler holds the advisory lock")
	}
	return nil
}
