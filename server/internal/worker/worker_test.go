package worker_test

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/polcortadellas/AREA/server/internal/db"
	"github.com/polcortadellas/AREA/server/internal/queue"
	"github.com/polcortadellas/AREA/server/internal/worker"
)

func environment(t *testing.T) (*pgxpool.Pool, *redis.Client) {
	t.Helper()
	base, redisURL := os.Getenv("DATABASE_URL"), os.Getenv("REDIS_URL")
	if base == "" || redisURL == "" {
		t.Skip("DATABASE_URL and REDIS_URL must be set (throwaway PostgreSQL and Redis)")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, base)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close(ctx)

	b := make([]byte, 6)
	_, _ = rand.Read(b)
	name := "area_worker_test_" + hex.EncodeToString(b)
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		conn, err := pgx.Connect(context.Background(), base)
		if err == nil {
			_, _ = conn.Exec(context.Background(), "DROP DATABASE "+name+" WITH (FORCE)")
			_ = conn.Close(context.Background())
		}
	})
	u, _ := url.Parse(base)
	u.Path = "/" + name
	if err := db.Migrate(u.String()); err != nil {
		t.Fatal(err)
	}
	pool, err := pgxpool.New(ctx, u.String())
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
	return pool, rdb
}

func pendingRuns(t *testing.T, pool *pgxpool.Pool, n int) []uuid.UUID {
	t.Helper()
	ctx := t.Context()
	var userID, workflowID uuid.UUID
	if err := pool.QueryRow(ctx,
		`INSERT INTO users (email, password_hash) VALUES ($1, 'x') RETURNING id`, uuid.NewString()+"@example.com",
	).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx,
		`INSERT INTO workflows (user_id, name) VALUES ($1, 'demo') RETURNING id`, userID,
	).Scan(&workflowID); err != nil {
		t.Fatal(err)
	}
	ids := make([]uuid.UUID, n)
	for i := range ids {
		if err := pool.QueryRow(ctx,
			`INSERT INTO runs (workflow_id, external_event_id) VALUES ($1, $2) RETURNING id`,
			workflowID, uuid.NewString(),
		).Scan(&ids[i]); err != nil {
			t.Fatal(err)
		}
	}
	return ids
}

type counter struct {
	mu   sync.Mutex
	runs map[uuid.UUID]int
}

func (c *counter) Execute(_ context.Context, id uuid.UUID) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.runs[id]++
	return nil
}

func (c *counter) count(id uuid.UUID) int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.runs[id]
}

func statusOf(t *testing.T, pool *pgxpool.Pool, id uuid.UUID) string {
	t.Helper()
	var s string
	if err := pool.QueryRow(t.Context(), `SELECT status FROM runs WHERE id = $1`, id).Scan(&s); err != nil {
		t.Fatal(err)
	}
	return s
}

// Runs queued while no worker is up, and queued twice, run exactly once: the
// second delivery finds the run no longer PENDING and is acknowledged away.
func TestWorkersRunEachQueuedRunExactlyOnce(t *testing.T) {
	pool, rdb := environment(t)
	ids := pendingRuns(t, pool, 5)

	q := queue.NewStreams(rdb)
	for _, id := range ids {
		if err := q.Enqueue(t.Context(), id); err != nil {
			t.Fatal(err)
		}
		if err := q.Enqueue(t.Context(), id); err != nil {
			t.Fatal(err)
		}
	}

	exec := &counter{runs: map[uuid.UUID]int{}}
	w := worker.New(pool, rdb, exec, "test")
	ctx, stop := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() { done <- w.Run(ctx, 3) }()

	deadline := time.Now().Add(15 * time.Second)
	for _, id := range ids {
		for statusOf(t, pool, id) != "SUCCEEDED" {
			if time.Now().After(deadline) {
				t.Fatalf("run %s never finished (status %s)", id, statusOf(t, pool, id))
			}
			time.Sleep(50 * time.Millisecond)
		}
	}
	time.Sleep(500 * time.Millisecond) // give the duplicates time to be read and dropped
	stop()
	if err := <-done; err != nil {
		t.Fatalf("run: %v", err)
	}

	for _, id := range ids {
		if n := exec.count(id); n != 1 {
			t.Fatalf("run %s executed %d times, want 1", id, n)
		}
	}
}

func TestRunStopsWhenContextIsCancelled(t *testing.T) {
	pool, rdb := environment(t)
	ctx, stop := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() { done <- worker.New(pool, rdb, &counter{runs: map[uuid.UUID]int{}}, "test").Run(ctx, 2) }()

	time.Sleep(200 * time.Millisecond)
	stop()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("run: %v", err)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("worker did not stop after cancellation")
	}
}

func TestRunRejectsZeroConcurrency(t *testing.T) {
	pool, rdb := environment(t)
	if err := worker.New(pool, rdb, &counter{runs: map[uuid.UUID]int{}}, "test").Run(t.Context(), 0); err == nil {
		t.Fatal("expected an error for concurrency 0")
	}
}

func waitSucceeded(t *testing.T, pool *pgxpool.Pool, ids []uuid.UUID) {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for _, id := range ids {
		for statusOf(t, pool, id) != "SUCCEEDED" {
			if time.Now().After(deadline) {
				t.Fatalf("run %s never finished (status %s)", id, statusOf(t, pool, id))
			}
			time.Sleep(50 * time.Millisecond)
		}
	}
}

func startFast(t *testing.T, pool *pgxpool.Pool, rdb *redis.Client, exec worker.Executor) (stop func()) {
	t.Helper()
	w := worker.New(pool, rdb, exec, "test")
	w.SweepEvery, w.StaleAfter, w.RetryEvery = 200*time.Millisecond, 500*time.Millisecond, 50*time.Millisecond
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan error, 1)
	go func() { done <- w.Run(ctx, 2) }()
	return func() {
		cancel()
		if err := <-done; err != nil {
			t.Fatalf("run: %v", err)
		}
	}
}

func TestSweepEnqueuesStalePendingRuns(t *testing.T) {
	pool, rdb := environment(t)
	ids := pendingRuns(t, pool, 3) // stored but never published, as after an api crash
	if _, err := pool.Exec(t.Context(), `UPDATE runs SET created_at = now() - interval '1 minute'`); err != nil {
		t.Fatal(err)
	}

	exec := &counter{runs: map[uuid.UUID]int{}}
	stop := startFast(t, pool, rdb, exec)
	waitSucceeded(t, pool, ids)
	time.Sleep(time.Second) // more sweeps pass; none may run a run again
	stop()

	for _, id := range ids {
		if n := exec.count(id); n != 1 {
			t.Fatalf("run %s executed %d times, want 1", id, n)
		}
	}
}

func TestReclaimsMessagesOfADeadConsumer(t *testing.T) {
	pool, rdb := environment(t)
	ids := pendingRuns(t, pool, 2)

	err := rdb.XGroupCreateMkStream(t.Context(), queue.Stream, worker.Group, "0").Err()
	if err != nil && !strings.HasPrefix(err.Error(), "BUSYGROUP") {
		t.Fatal(err)
	}
	q := queue.NewStreams(rdb)
	for _, id := range ids {
		if err := q.Enqueue(t.Context(), id); err != nil {
			t.Fatal(err)
		}
	}
	// A consumer reads the messages and dies before acknowledging them.
	if err := rdb.XReadGroup(t.Context(), &redis.XReadGroupArgs{
		Group: worker.Group, Consumer: "dead", Streams: []string{queue.Stream, ">"}, Count: 100,
	}).Err(); err != nil {
		t.Fatal(err)
	}

	exec := &counter{runs: map[uuid.UUID]int{}}
	stop := startFast(t, pool, rdb, exec)
	waitSucceeded(t, pool, ids)
	stop()

	for _, id := range ids {
		if n := exec.count(id); n != 1 {
			t.Fatalf("run %s executed %d times, want 1", id, n)
		}
	}
}

// flaky asks for a retry 300ms later on its first two executions.
type flaky struct {
	mu    sync.Mutex
	calls []time.Time
}

func (f *flaky) Execute(context.Context, uuid.UUID) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, time.Now())
	if len(f.calls) < 3 {
		return &worker.RetryLater{At: time.Now().Add(300 * time.Millisecond), Err: errors.New("503")}
	}
	return nil
}

func TestRetryLaterRunsAgainWhenDue(t *testing.T) {
	pool, rdb := environment(t)
	ids := pendingRuns(t, pool, 1)
	if err := queue.NewStreams(rdb).Enqueue(t.Context(), ids[0]); err != nil {
		t.Fatal(err)
	}

	exec := &flaky{}
	stop := startFast(t, pool, rdb, exec)
	waitSucceeded(t, pool, ids)
	stop()

	exec.mu.Lock()
	defer exec.mu.Unlock()
	if len(exec.calls) != 3 {
		t.Fatalf("executed %d times, want 3", len(exec.calls))
	}
	for i := 1; i < len(exec.calls); i++ {
		if gap := exec.calls[i].Sub(exec.calls[i-1]); gap < 300*time.Millisecond {
			t.Errorf("attempt %d ran %v after the previous one, before its retry time", i+1, gap)
		}
	}
}

func waitStatus(t *testing.T, pool *pgxpool.Pool, id uuid.UUID, want string) {
	t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for statusOf(t, pool, id) != want {
		if time.Now().After(deadline) {
			t.Fatalf("run %s is %s, want %s", id, statusOf(t, pool, id), want)
		}
		time.Sleep(50 * time.Millisecond)
	}
}

func TestExhaustedRunsAreDeadLettered(t *testing.T) {
	pool, rdb := environment(t)
	ids := pendingRuns(t, pool, 2)
	q := queue.NewStreams(rdb)
	for _, id := range ids {
		if err := q.Enqueue(t.Context(), id); err != nil {
			t.Fatal(err)
		}
	}
	exhausted := ids[0]
	stop := startFast(t, pool, rdb, worker.ExecutorFunc(func(_ context.Context, id uuid.UUID) error {
		if id == exhausted {
			return fmt.Errorf("%w after 3 attempts: discord: 503", worker.ErrExhausted)
		}
		return errors.New("discord: 400 bad request")
	}))
	waitStatus(t, pool, ids[0], "DEAD")
	waitStatus(t, pool, ids[1], "FAILED")
	stop()
}

// A worker that died after the claim leaves the run RUNNING: the sweep fails it so it can be replayed.
func TestSweepFailsRunsWhoseWorkerDied(t *testing.T) {
	pool, rdb := environment(t)
	ids := pendingRuns(t, pool, 2)
	if _, err := pool.Exec(t.Context(),
		`UPDATE runs SET status = 'RUNNING', started_at = now(), claimed_at = now() - interval '1 hour' WHERE id = $1`, ids[0]); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(t.Context(),
		`UPDATE runs SET status = 'RUNNING', started_at = now(), claimed_at = now() WHERE id = $1`, ids[1]); err != nil {
		t.Fatal(err)
	}
	stop := startFast(t, pool, rdb, &counter{runs: map[uuid.UUID]int{}})
	waitStatus(t, pool, ids[0], "FAILED")
	stop()
	if s := statusOf(t, pool, ids[1]); s != "RUNNING" {
		t.Errorf("a run claimed just now = %s, want RUNNING", s)
	}
}

// Redis restarted without its data, or flushed, takes the consumer group with it.
func TestRecreatesTheGroupWhenRedisLosesItsData(t *testing.T) {
	pool, rdb := environment(t)
	// A database of its own: other packages' tests use the default one at the same time.
	opt := *rdb.Options()
	opt.DB = 15
	rdb = redis.NewClient(&opt)
	t.Cleanup(func() { _ = rdb.Close() })

	exec := &counter{runs: map[uuid.UUID]int{}}
	stop := startFast(t, pool, rdb, exec)
	defer stop()
	before := pendingRuns(t, pool, 1)
	if err := queue.NewStreams(rdb).Enqueue(t.Context(), before[0]); err != nil {
		t.Fatal(err)
	}
	waitSucceeded(t, pool, before) // the worker is reading, so the group exists

	if err := rdb.FlushDB(t.Context()).Err(); err != nil {
		t.Fatal(err)
	}
	after := pendingRuns(t, pool, 1) // never published by the test: the sweep must do it
	waitSucceeded(t, pool, after)
	if n := exec.count(after[0]); n != 1 {
		t.Errorf("run executed %d times, want 1", n)
	}
}
