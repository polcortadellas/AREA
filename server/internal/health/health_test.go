package health_test

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/polcortadellas/AREA/server/internal/health"
)

type body struct {
	Status string            `json:"status"`
	Checks map[string]string `json:"checks"`
}

func checker(t *testing.T) health.Checker {
	t.Helper()
	dbURL, redisURL := os.Getenv("DATABASE_URL"), os.Getenv("REDIS_URL")
	if dbURL == "" || redisURL == "" {
		t.Skip("DATABASE_URL and REDIS_URL must be set (throwaway PostgreSQL and Redis)")
	}
	pool, err := pgxpool.New(t.Context(), dbURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	opt, err := redis.ParseURL(redisURL)
	if err != nil {
		t.Fatal(err)
	}
	rdb := redis.NewClient(opt)
	t.Cleanup(func() { _ = rdb.Close() })

	// A private stream and lock key, so workers and schedulers of other tests do not count.
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	stream := "health_test_" + hex.EncodeToString(b)
	t.Cleanup(func() { rdb.Del(context.Background(), stream) })
	return health.Checker{Pool: pool, Redis: rdb, Stream: stream, Group: "workers", LockKey: int64(binary.BigEndian.Uint64(b))}
}

func probe(t *testing.T, c health.Checker, wantStatus int) body {
	t.Helper()
	start := time.Now()
	rec := httptest.NewRecorder()
	c.ServeHTTP(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/healthz", nil))
	if took := time.Since(start); took >= time.Second {
		t.Errorf("took %s, want under 1s", took)
	}
	if rec.Code != wantStatus {
		t.Fatalf("status %d, want %d: %s", rec.Code, wantStatus, rec.Body)
	}
	var b body
	if err := json.Unmarshal(rec.Body.Bytes(), &b); err != nil {
		t.Fatal(err)
	}
	return b
}

func expect(t *testing.T, got body, want map[string]string) {
	t.Helper()
	for name, state := range want {
		if got.Checks[name] != state {
			t.Errorf("%s = %q, want %q (all: %v)", name, got.Checks[name], state, got.Checks)
		}
	}
}

func TestHealthyWithAFreshConsumerAndTheLock(t *testing.T) {
	c := checker(t)

	// Nothing reads the stream and nobody holds the lock yet.
	expect(t, probe(t, c, 503), map[string]string{"postgres": "ok", "redis": "ok", "workers": "down", "scheduler": "down"})

	workerAndScheduler(t, c)

	got := probe(t, c, 200)
	if got.Status != "ok" {
		t.Errorf("status %q, want ok", got.Status)
	}
	expect(t, got, map[string]string{"oidc": "not_configured"})
}

// workerAndScheduler makes a consumer read the stream and holds the scheduler lock until the test ends.
func workerAndScheduler(t *testing.T, c health.Checker) {
	t.Helper()
	ctx := t.Context()
	if err := c.Redis.XGroupCreateMkStream(ctx, c.Stream, c.Group, "0").Err(); err != nil {
		t.Fatal(err)
	}
	err := c.Redis.XReadGroup(ctx, &redis.XReadGroupArgs{
		Group: c.Group, Consumer: "w-0", Streams: []string{c.Stream, ">"}, Count: 1, Block: 10 * time.Millisecond,
	}).Err()
	if err != nil && !errors.Is(err, redis.Nil) {
		t.Fatal(err)
	}
	conn, err := c.Pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(ctx, `SELECT pg_advisory_lock($1)`, c.LockKey); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = conn.Exec(context.Background(), `SELECT pg_advisory_unlock($1)`, c.LockKey)
		conn.Release()
	})
}

func TestOIDCProvider(t *testing.T) {
	for _, tc := range []struct {
		name, state, status string
		handler             http.HandlerFunc
	}{
		{"up", "ok", "ok", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{"keys":[]}`)) }},
		{"down", "down", "degraded", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusInternalServerError) }},
		{"slow", "timeout", "degraded", func(w http.ResponseWriter, r *http.Request) {
			select {
			case <-time.After(2 * time.Second):
			case <-r.Context().Done():
			}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := checker(t)
			workerAndScheduler(t, c)
			provider := httptest.NewServer(tc.handler)
			t.Cleanup(provider.Close)
			c.OIDC = provider.URL + "/certs"

			got := probe(t, c, 200)
			expect(t, got, map[string]string{"oidc": tc.state, "postgres": "ok", "redis": "ok", "workers": "ok", "scheduler": "ok"})
			if got.Status != tc.status {
				t.Errorf("status %q, want %s", got.Status, tc.status)
			}
		})
	}
}

func TestRedisDownNamesRedis(t *testing.T) {
	c := checker(t)
	c.Redis = redis.NewClient(&redis.Options{Addr: "127.0.0.1:1"})
	t.Cleanup(func() { _ = c.Redis.Close() })

	got := probe(t, c, 503)
	// A refused dial is retried past the deadline, so either state names Redis.
	if got.Checks["redis"] != "down" && got.Checks["redis"] != "timeout" {
		t.Errorf("redis = %q, want down or timeout", got.Checks["redis"])
	}
	expect(t, got, map[string]string{"postgres": "ok", "workers": "skipped"})
	if got.Status != "unavailable" {
		t.Errorf("status %q, want unavailable", got.Status)
	}
}

func TestPostgresDownNamesPostgres(t *testing.T) {
	c := checker(t)
	pool, err := pgxpool.New(t.Context(), "postgres://x:x@127.0.0.1:1/x?connect_timeout=1")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	c.Pool = pool

	expect(t, probe(t, c, 503), map[string]string{"postgres": "down", "scheduler": "skipped", "redis": "ok"})
}
