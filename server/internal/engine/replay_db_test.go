package engine_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/polcortadellas/AREA/server/internal/api"
	"github.com/polcortadellas/AREA/server/internal/auth"
	"github.com/polcortadellas/AREA/server/internal/connectors/discord"
	"github.com/polcortadellas/AREA/server/internal/connectors/dummy"
	"github.com/polcortadellas/AREA/server/internal/engine"
	"github.com/polcortadellas/AREA/server/internal/node"
	"github.com/polcortadellas/AREA/server/internal/worker"
)

// brokenDiscord answers 503 to the messages in down, 200 to the others.
type brokenDiscord struct {
	mu    sync.Mutex
	down  map[string]bool
	calls map[string]int
}

func (f *brokenDiscord) RoundTrip(req *http.Request) (*http.Response, error) {
	var msg struct {
		Content string `json:"content"`
	}
	_ = json.NewDecoder(req.Body).Decode(&msg)
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls[msg.Content]++
	status, body := http.StatusOK, `{"id":"1","channel_id":"2"}`
	if f.down[msg.Content] {
		status, body = http.StatusServiceUnavailable, `{"message":"down"}`
	}
	return &http.Response{StatusCode: status, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(body))}, nil
}

type noQueue struct{}

func (noQueue) Enqueue(context.Context, uuid.UUID) error { return nil }

// F-05: reaction 2 of 4 is dead-lettered, the cause is fixed and the run is
// replayed: reaction 1 is not executed again and 2 to 4 complete. The trigger
// keeps the time it first finished through the retries and the replay (#154).
func TestReplayResumesAtTheFailedStep(t *testing.T) {
	pool := database(t)
	fake := &brokenDiscord{down: map[string]bool{"r2": true}, calls: map[string]int{}}
	reg := node.NewRegistry()
	reg.RegisterService(dummy.Service)
	reg.RegisterTrigger(dummy.Counter{})
	reg.RegisterService(discord.Service)
	reg.RegisterReaction(discord.SendMessage{Transport: fake})
	e := engine.New(pool, reg)
	e.Retry = engine.RetryPolicy{MaxAttempts: 3, BaseDelay: time.Millisecond, MaxDelay: time.Millisecond}

	user, workflow := ownerAndWorkflow(t, pool)
	trigger := addNode(t, pool, workflow, node.KindTrigger, "dummy.counter", node.Values{})
	prev := trigger
	reactions := map[string]string{}
	for _, name := range []string{"r1", "r2", "r3", "r4"} {
		id := addNode(t, pool, workflow, node.KindReaction, "discord.send_message",
			node.Values{"webhook_url": "https://discord.com/api/webhooks/1/token", "content": name})
		addEdge(t, pool, workflow, prev, id, "")
		reactions[name], prev = id, id
	}
	run := newRun(t, pool, workflow, node.Values{"count": 1})

	// What the worker does: execute until the run is no longer postponed, then store its status.
	execute := func() error {
		for {
			err := e.Execute(t.Context(), run)
			if !errors.As(err, new(*worker.RetryLater)) {
				return err
			}
		}
	}
	if err := e.Execute(t.Context(), run); !errors.As(err, new(*worker.RetryLater)) {
		t.Fatalf("first attempt: err = %v, want a retry", err)
	}
	finishedAt := func() time.Time {
		var at time.Time
		if err := pool.QueryRow(t.Context(),
			`SELECT finished_at FROM run_steps WHERE run_id = $1 AND node_id = $2`, run, trigger,
		).Scan(&at); err != nil {
			t.Fatal(err)
		}
		return at
	}
	first := finishedAt()
	if err := execute(); !errors.Is(err, worker.ErrExhausted) {
		t.Fatalf("err = %v, want retries exhausted", err)
	}
	if _, err := pool.Exec(t.Context(), `UPDATE runs SET status = 'DEAD' WHERE id = $1`, run); err != nil {
		t.Fatal(err)
	}

	fake.mu.Lock()
	fake.down["r2"] = false // the cause is removed
	fake.mu.Unlock()
	if status := replay(t, pool, user, run); status != http.StatusAccepted {
		t.Fatalf("replay = %d, want 202", status)
	}
	if err := execute(); err != nil {
		t.Fatalf("replayed run failed: %v", err)
	}

	want := map[string]int{"r1": 1, "r2": 4, "r3": 1, "r4": 1} // r2: 3 attempts, then 1 after the replay
	for name, n := range want {
		if fake.calls[name] != n {
			t.Errorf("%s executed %d times, want %d", name, fake.calls[name], n)
		}
	}
	got := steps(t, pool, run)
	for name, id := range reactions {
		if got[id].status != "SUCCEEDED" {
			t.Errorf("%s = %s, want SUCCEEDED", name, got[id].status)
		}
	}
	if got := finishedAt(); !got.Equal(first) {
		t.Errorf("trigger finished_at moved from %v to %v", first, got)
	}
	if status := replay(t, pool, user, run); status != http.StatusConflict {
		t.Errorf("replay of a PENDING run = %d, want 409", status)
	}
	if status := replay(t, pool, uuid.New(), run); status != http.StatusNotFound {
		t.Errorf("replay by another user = %d, want 404", status)
	}
}

func ownerAndWorkflow(t *testing.T, pool *pgxpool.Pool) (user, workflow uuid.UUID) {
	t.Helper()
	if err := pool.QueryRow(t.Context(),
		`INSERT INTO users (email, password_hash) VALUES ($1, 'x') RETURNING id`, uuid.NewString()+"@example.com",
	).Scan(&user); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(t.Context(),
		`INSERT INTO workflows (user_id, name) VALUES ($1, 'four reactions') RETURNING id`, user,
	).Scan(&workflow); err != nil {
		t.Fatal(err)
	}
	return user, workflow
}

func replay(t *testing.T, pool *pgxpool.Pool, user, run uuid.UUID) int {
	t.Helper()
	tokens, err := auth.NewTokens(strings.Repeat("k", auth.MinSecretLen), time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	token, _, err := tokens.Issue(user)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("POST /runs/{runId}/replay", tokens.RequireAuth(api.ReplayRun(pool, noQueue{})))
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/runs/"+run.String()+"/replay", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec.Code
}
