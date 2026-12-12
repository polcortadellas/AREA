package github_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"testing"
	"time"

	"github.com/polcortadellas/AREA/server/internal/connectors/github"
	"github.com/polcortadellas/AREA/server/internal/node"
)

// Newest first, like GitHub. Run 58 is still going, and 55 has been queued
// for three days.
const runsBefore = `{"workflow_runs": [
	{"id": 60, "name": "CI", "head_branch": "dev", "head_sha": "c60", "html_url": "https://github.com/o/r/actions/runs/60",
	 "status": "completed", "conclusion": "failure", "created_at": "2026-12-10T11:58:00Z", "actor": {"login": "edu"}},
	{"id": 58, "name": "CI", "head_branch": "main", "head_sha": "c58", "html_url": "https://github.com/o/r/actions/runs/58",
	 "status": "in_progress", "conclusion": null, "created_at": "2026-12-10T11:30:00Z", "actor": {"login": "pol"}},
	{"id": 57, "name": "Deploy", "head_branch": "main", "head_sha": "c57", "html_url": "https://github.com/o/r/actions/runs/57",
	 "status": "completed", "conclusion": "failure", "created_at": "2026-12-10T11:20:00Z", "actor": {"login": "pol"}},
	{"id": 56, "name": "CI", "head_branch": "dev", "head_sha": "c56", "html_url": "https://github.com/o/r/actions/runs/56",
	 "status": "completed", "conclusion": "success", "created_at": "2026-12-10T11:10:00Z", "actor": {"login": "edu"}},
	{"id": 55, "name": "CI", "head_branch": "old", "head_sha": "c55", "html_url": "https://github.com/o/r/actions/runs/55",
	 "status": "queued", "conclusion": null, "created_at": "2026-12-07T11:00:00Z", "actor": {"login": "edu"}},
	{"id": 50, "name": "CI", "head_branch": "dev", "head_sha": "c50", "html_url": "https://github.com/o/r/actions/runs/50",
	 "status": "completed", "conclusion": "failure", "created_at": "2026-12-10T10:00:00Z", "actor": {"login": "edu"}}
]}`

// Later on, run 58 has failed too.
const runsAfter = `{"workflow_runs": [
	{"id": 60, "name": "CI", "head_branch": "dev", "head_sha": "c60", "html_url": "https://github.com/o/r/actions/runs/60",
	 "status": "completed", "conclusion": "failure", "created_at": "2026-12-10T11:58:00Z", "actor": {"login": "edu"}},
	{"id": 58, "name": "CI", "head_branch": "main", "head_sha": "c58", "html_url": "https://github.com/o/r/actions/runs/58",
	 "status": "completed", "conclusion": "failure", "created_at": "2026-12-10T11:30:00Z", "actor": {"login": "pol"}},
	{"id": 57, "name": "Deploy", "head_branch": "main", "head_sha": "c57", "html_url": "https://github.com/o/r/actions/runs/57",
	 "status": "completed", "conclusion": "failure", "created_at": "2026-12-10T11:20:00Z", "actor": {"login": "pol"}}
]}`

// fakeRuns answers the runs endpoint with *body and records each query.
func fakeRuns(t *testing.T, body *string) (http.RoundTripper, *[]url.Values) {
	var queries []url.Values
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/repos/o/r/actions/runs" {
			w.WriteHeader(http.StatusNotFound)
			_, _ = io.WriteString(w, `{"message": "Not Found"}`)
			return
		}
		queries = append(queries, r.URL.Query())
		_, _ = io.WriteString(w, *body)
	}))
	t.Cleanup(srv.Close)
	target, _ := url.Parse(srv.URL)
	return roundTripFunc(func(r *http.Request) (*http.Response, error) {
		r = r.Clone(r.Context())
		r.URL.Scheme, r.URL.Host = target.Scheme, target.Host
		return http.DefaultTransport.RoundTrip(r)
	}), &queries
}

func runIDs(events []node.Event) []string {
	var ids []string
	for _, e := range events {
		ids = append(ids, e.ID)
	}
	return ids
}

func TestCIFailed(t *testing.T) {
	body := runsBefore
	transport, queries := fakeRuns(t, &body)
	now := func() time.Time { return time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC) }
	trigger := github.CIFailed{Transport: transport, Now: now}
	config := node.Values{"repo": "o/r"}

	// First poll: nothing fires, and the cursor stops before the running run 58.
	events, next, err := trigger.Poll(t.Context(), config, "", creds)
	if err != nil || len(events) != 0 || next != "57" {
		t.Fatalf("first poll: %d events, cursor %q, err %v", len(events), next, err)
	}

	events, next, err = trigger.Poll(t.Context(), config, "50", creds)
	if err != nil {
		t.Fatal(err)
	}
	if ids := runIDs(events); !slices.Equal(ids, []string{"57"}) || next != "57" {
		t.Fatalf("got %v, cursor %q; want [57], cursor 57", ids, next)
	}
	want := node.Values{
		"repo": "o/r", "workflow": "Deploy", "branch": "main", "commit": "c57",
		"actor": "pol", "url": "https://github.com/o/r/actions/runs/57",
	}
	for _, out := range trigger.OutputSchema() {
		if events[0].Outputs[out.Key] != want[out.Key] {
			t.Errorf("%s = %v, want %v", out.Key, events[0].Outputs[out.Key], want[out.Key])
		}
	}

	// Run 58 finishes with a failure: it fires now, before 60.
	body = runsAfter
	events, next, err = trigger.Poll(t.Context(), config, next, creds)
	if ids := runIDs(events); err != nil || !slices.Equal(ids, []string{"58", "60"}) || next != "60" {
		t.Fatalf("got %v, cursor %q, err %v; want [58 60], cursor 60", ids, next, err)
	}
	if events, next, _ := trigger.Poll(t.Context(), config, "60", creds); len(events) != 0 || next != "60" {
		t.Errorf("nothing new: %d events, cursor %q", len(events), next)
	}

	// The workflow filter skips Deploy but the cursor still moves.
	events, next, _ = trigger.Poll(t.Context(), node.Values{"repo": "o/r", "workflow": "CI"}, "56", creds)
	if len(events) != 2 || next != "60" {
		t.Errorf("workflow filter: got %v, cursor %q", runIDs(events), next)
	}

	// The branch filter is sent to GitHub.
	_, _, _ = trigger.Poll(t.Context(), node.Values{"repo": "o/r", "branch": "feature/x"}, "60", creds)
	if got := (*queries)[len(*queries)-1].Get("branch"); got != "feature/x" {
		t.Errorf("branch query = %q, want feature/x", got)
	}
	if (*queries)[0].Has("branch") {
		t.Error("no branch filter was set, but one was sent")
	}
}

func TestCIFailedErrors(t *testing.T) {
	body := runsBefore
	transport, _ := fakeRuns(t, &body)
	trigger := github.CIFailed{Transport: transport}

	if _, _, err := trigger.Poll(t.Context(), node.Values{"repo": "o/other"}, "50", creds); err == nil {
		t.Error("a 404 from GitHub should fail the poll")
	}
	if _, _, err := trigger.Poll(t.Context(), node.Values{"repo": "o/r"}, "", node.Credentials{}); err == nil {
		t.Error("polling without a token should fail")
	}
	if _, _, err := trigger.Poll(t.Context(), node.Values{"repo": "o/r"}, "x", creds); err == nil {
		t.Error("an invalid cursor should fail")
	}
	if err := trigger.ValidateConfig(node.Values{"repo": "o/r/x"}); err == nil {
		t.Error("an invalid repo should be rejected")
	}
	if err := trigger.ValidateConfig(node.Values{"repo": "o/r", "branch": "dev", "workflow": "CI"}); err != nil {
		t.Errorf("a valid config was rejected: %v", err)
	}
}
