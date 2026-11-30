package github_test

import (
	"errors"
	"net/http"
	"testing"

	"github.com/polcortadellas/AREA/server/internal/connectors/github"
	"github.com/polcortadellas/AREA/server/internal/node"
)

const pulls = `[
	{"id": 503, "number": 12, "title": "Add labels", "html_url": "https://github.com/o/r/pull/12", "user": {"login": "bob"},
	 "base": {"ref": "dev"}, "head": {"ref": "103-m-31-labels"}},
	{"id": 502, "number": 10, "title": "Fix login", "html_url": "https://github.com/o/r/pull/10", "user": {"login": "alice"},
	 "base": {"ref": "main"}, "head": {"ref": "fix-login"}},
	{"id": 501, "number": 7, "title": "Old one", "html_url": "https://github.com/o/r/pull/7", "user": {"login": "alice"},
	 "base": {"ref": "dev"}, "head": {"ref": "old"}}
]`

func TestNewPR(t *testing.T) {
	f := &fakeGitHub{status: http.StatusOK, reply: pulls}
	trigger := github.NewPR{Transport: f.transport(t)}
	config := node.Values{"repo": "o/r"}

	events, next, err := trigger.Poll(t.Context(), config, "", creds)
	if err != nil {
		t.Fatal(err)
	}
	if len(events) != 0 || next != "12" {
		t.Fatalf("first poll: %d events, cursor %q; want none and 12", len(events), next)
	}
	if f.path != "/repos/o/r/pulls" || f.query.Get("state") != "all" || f.query.Get("sort") != "created" {
		t.Errorf("request = %s?%s", f.path, f.query.Encode())
	}
	if f.headers.Get("Authorization") != "Bearer secret-token" {
		t.Errorf("headers = %v", f.headers)
	}

	events, next, err = trigger.Poll(t.Context(), config, "7", creds)
	if err != nil {
		t.Fatal(err)
	}
	if next != "12" || len(events) != 2 {
		t.Fatalf("got %d events and cursor %q, want pull requests 10 and 12 and cursor 12", len(events), next)
	}
	want := node.Values{
		"repo": "o/r", "number": float64(10), "title": "Fix login", "author": "alice",
		"url": "https://github.com/o/r/pull/10", "base": "main", "head": "fix-login",
	}
	for k, v := range want {
		if events[0].Outputs[k] != v {
			t.Errorf("oldest event first: %s = %v, want %v", k, events[0].Outputs[k], v)
		}
	}
	if events[0].ID != "502" || events[1].Outputs["head"] != "103-m-31-labels" {
		t.Errorf("events = %+v", events)
	}

	for _, out := range (github.NewPR{}).OutputSchema() {
		if _, ok := events[0].Outputs[out.Key]; !ok {
			t.Errorf("declared output %q is missing from the event", out.Key)
		}
	}

	if _, _, err := trigger.Poll(t.Context(), config, "", node.Credentials{}); err == nil {
		t.Error("polling without a token should fail")
	}
	if err := (github.NewPR{}).ValidateConfig(node.Values{"repo": "not a repo"}); !errors.Is(err, node.ErrInvalidConfig) {
		t.Errorf("invalid repo: got %v", err)
	}
}
