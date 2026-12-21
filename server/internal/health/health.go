// Package health serves GET /healthz (F-10): PostgreSQL, Redis, the workers,
// the scheduler and the Google sign-in provider, answered in under a second.
package health

import (
	"context"
	"errors"
	"fmt"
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
	// OIDC is the JWKS URL of the sign-in provider, empty when Google sign-in is not configured.
	OIDC string
}

type result struct {
	name string
	err  error
}

func (c Checker) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), timeout)
	defer cancel()

	// Buffered so a check still running after the deadline never blocks.
	results := make(chan result, 5)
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
	if c.OIDC != "" {
		checks["oidc"] = "timeout"
		go func() { results <- result{"oidc", c.oidc(ctx)} }()
	}
	pending := len(checks)
	if c.OIDC == "" {
		checks["oidc"] = "not_configured"
	}
collect:
	for range pending {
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
	status := "ok"
	for name, s := range checks {
		if name != "oidc" && s != "ok" {
			status = "unavailable"
		}
	}
	// Local login and runs still work without Google, so its outage only degrades the product.
	if status == "ok" && checks["oidc"] != "ok" && checks["oidc"] != "not_configured" {
		status = "degraded"
	}

	w.Header().Set("Cache-Control", "no-store")
	code := http.StatusOK
	if status == "unavailable" {
		code = http.StatusServiceUnavailable
	}
	httpjson.Write(w, code, map[string]any{"status": status, "checks": checks})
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

// oidc is up when the provider serves the keys that verify its ID tokens, every Google sign-in needs them.
func (c Checker) oidc(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.OIDC, nil)
	if err != nil {
		return err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("JWKS answered %d", resp.StatusCode)
	}
	return nil
}
