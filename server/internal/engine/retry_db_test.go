package engine_test

import (
	"errors"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/polcortadellas/AREA/server/internal/connectors/discord"
	"github.com/polcortadellas/AREA/server/internal/connectors/dummy"
	"github.com/polcortadellas/AREA/server/internal/engine"
	"github.com/polcortadellas/AREA/server/internal/node"
	"github.com/polcortadellas/AREA/server/internal/worker"
)

const webhook = "https://discord.com/api/webhooks/1/token"

// fakeDiscord answers the message "first" with 200, and "second" with the
// statuses in failures before answering 200.
type fakeDiscord struct {
	mu       sync.Mutex
	failures []int
	calls    map[string]int
}

func (f *fakeDiscord) RoundTrip(req *http.Request) (*http.Response, error) {
	body, _ := io.ReadAll(req.Body)
	f.mu.Lock()
	defer f.mu.Unlock()
	msg := "first"
	if strings.Contains(string(body), `"second"`) {
		msg = "second"
	}
	f.calls[msg]++
	status, answer := http.StatusOK, `{"id":"42","channel_id":"7"}`
	if msg == "second" && f.calls[msg] <= len(f.failures) {
		status, answer = f.failures[f.calls[msg]-1], `{"message":"nope"}`
	}
	return &http.Response{StatusCode: status, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(answer))}, nil
}

func TestEngineRetriesTransientFailures(t *testing.T) {
	pool := database(t)
	cases := map[string]struct {
		failures     []int
		wantCalls    int
		wantStatus   string
		wantAttempts int
	}{
		"503 twice then 200": {[]int{503, 503}, 3, "SUCCEEDED", 3},
		"429 once then 200":  {[]int{429}, 2, "SUCCEEDED", 2},
		"always 503":         {[]int{503, 503, 503, 503, 503}, 3, "FAILED", 3},
		"400 is not retried": {[]int{400}, 1, "FAILED", 1},
		"404 is not retried": {[]int{404, 404}, 1, "FAILED", 1},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			fake := &fakeDiscord{failures: tc.failures, calls: map[string]int{}}
			reg := node.NewRegistry()
			reg.RegisterService(dummy.Service)
			reg.RegisterTrigger(dummy.Counter{})
			reg.RegisterReaction(dummy.Echo{})
			reg.RegisterService(discord.Service)
			reg.RegisterReaction(discord.SendMessage{Transport: fake})
			e := engine.New(pool, reg)
			e.Retry = engine.RetryPolicy{MaxAttempts: 3, BaseDelay: 10 * time.Millisecond, MaxDelay: 20 * time.Millisecond}

			// demo with count 1 takes the false branch: small -> first -> second
			d := demoWorkflow(t, pool)
			first := addNode(t, pool, d.workflow, node.KindReaction, "discord.send_message", node.Values{"webhook_url": webhook, "content": "first"})
			second := addNode(t, pool, d.workflow, node.KindReaction, "discord.send_message", node.Values{"webhook_url": webhook, "content": "second"})
			addEdge(t, pool, d.workflow, d.small, first, "")
			addEdge(t, pool, d.workflow, first, second, "")

			run := newRun(t, pool, d.workflow, node.Values{"count": 1})
			var err error
			for range 10 {
				err = e.Execute(t.Context(), run)
				var later *worker.RetryLater
				if !errors.As(err, &later) {
					break
				}
				if wait := time.Until(later.At); wait > 20*time.Millisecond {
					t.Fatalf("retry in %v, above RETRY_MAX_DELAY", wait)
				}
				var status string
				var next *time.Time
				if qErr := pool.QueryRow(t.Context(),
					`SELECT status, next_retry_at FROM run_steps WHERE run_id = $1 AND node_id = $2`, run, second,
				).Scan(&status, &next); qErr != nil {
					t.Fatal(qErr)
				}
				if status != "PENDING" || next == nil {
					t.Fatalf("waiting step = %s, next_retry_at %v, want PENDING with a time", status, next)
				}
			}

			if got := fake.calls["second"]; got != tc.wantCalls {
				t.Errorf("second reaction called %d times, want %d", got, tc.wantCalls)
			}
			if got := fake.calls["first"]; got != 1 {
				t.Errorf("first reaction called %d times, want 1 (a retry must not repeat it)", got)
			}
			if (err == nil) != (tc.wantStatus == "SUCCEEDED") {
				t.Errorf("err = %v, want status %s", err, tc.wantStatus)
			}
			var status string
			var attempt int
			if qErr := pool.QueryRow(t.Context(),
				`SELECT status, attempt FROM run_steps WHERE run_id = $1 AND node_id = $2`, run, second,
			).Scan(&status, &attempt); qErr != nil {
				t.Fatal(qErr)
			}
			if status != tc.wantStatus || attempt != tc.wantAttempts {
				t.Errorf("step = %s attempt %d, want %s attempt %d", status, attempt, tc.wantStatus, tc.wantAttempts)
			}
		})
	}
}
