package github_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"testing"

	"github.com/polcortadellas/AREA/server/internal/connectors/github"
	"github.com/polcortadellas/AREA/server/internal/node"
)

// Not sorted on purpose: the triggers must sort by ID themselves.
const issueEvents = `[
	{"id": 905, "event": "merged", "actor": {"login": "pol"},
	 "issue": {"number": 12, "title": "Add labels", "html_url": "https://github.com/o/r/pull/12", "pull_request": {}}},
	{"id": 901, "event": "assigned", "actor": {"login": "pol"}, "assignee": {"login": "edu"},
	 "issue": {"number": 3, "title": "Crash on login", "html_url": "https://github.com/o/r/issues/3"}},
	{"id": 903, "event": "review_requested", "actor": {"login": "edu"}, "requested_reviewer": {"login": "keigan"},
	 "issue": {"number": 12, "title": "Add labels", "html_url": "https://github.com/o/r/pull/12", "pull_request": {}}},
	{"id": 902, "event": "assigned", "actor": {"login": "pol"}, "assignee": {"login": "achille"},
	 "issue": {"number": 12, "title": "Add labels", "html_url": "https://github.com/o/r/pull/12", "pull_request": {}}},
	{"id": 904, "event": "labeled", "actor": {"login": "pol"},
	 "issue": {"number": 3, "title": "Crash on login", "html_url": "https://github.com/o/r/issues/3"}},
	{"id": 899, "event": "assigned", "actor": {"login": "pol"}, "assignee": {"login": "old"},
	 "issue": {"number": 1, "title": "Old", "html_url": "https://github.com/o/r/issues/1"}}
]`

// routedGitHub answers each API path with its own body.
func routedGitHub(t *testing.T, replies map[string]string) (http.RoundTripper, *[]string) {
	var paths []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		reply, ok := replies[r.URL.Path]
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			_, _ = io.WriteString(w, `{"message": "Not Found"}`)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, reply)
	}))
	t.Cleanup(srv.Close)
	target, _ := url.Parse(srv.URL)
	return roundTripFunc(func(r *http.Request) (*http.Response, error) {
		r = r.Clone(r.Context())
		r.URL.Scheme, r.URL.Host = target.Scheme, target.Host
		return http.DefaultTransport.RoundTrip(r)
	}), &paths
}

func TestIssueEventTriggers(t *testing.T) {
	transport, paths := routedGitHub(t, map[string]string{
		"/repos/o/r/issues/events": issueEvents,
		"/repos/o/r/pulls/12":      `{"id": 1, "number": 12, "base": {"ref": "dev"}, "head": {"ref": "labels"}}`,
	})
	config := node.Values{"repo": "o/r"}

	cases := []struct {
		trigger node.TriggerNode
		id      string
		want    node.Values
	}{
		{github.IssueAssigned{Transport: transport}, "901", node.Values{
			"repo": "o/r", "number": float64(3), "title": "Crash on login", "assignee": "edu", "url": "https://github.com/o/r/issues/3",
		}},
		{github.ReviewRequested{Transport: transport}, "903", node.Values{
			"repo": "o/r", "number": float64(12), "title": "Add labels", "reviewer": "keigan", "url": "https://github.com/o/r/pull/12",
		}},
		{github.PRMerged{Transport: transport}, "905", node.Values{
			"repo": "o/r", "number": float64(12), "title": "Add labels", "merged_by": "pol", "base": "dev", "url": "https://github.com/o/r/pull/12",
		}},
	}
	for _, tc := range cases {
		name := tc.trigger.Metadata().ID()
		t.Run(name, func(t *testing.T) {
			events, next, err := tc.trigger.Poll(t.Context(), config, "", creds)
			if err != nil {
				t.Fatal(err)
			}
			if len(events) != 0 || next != "905" {
				t.Fatalf("first poll: %d events, cursor %q; want none and 905", len(events), next)
			}

			// From 900: the assignment of a pull request (902) and the label (904) are not for any of them.
			events, next, err = tc.trigger.Poll(t.Context(), config, "900", creds)
			if err != nil {
				t.Fatal(err)
			}
			if next != "905" || len(events) != 1 || events[0].ID != tc.id {
				t.Fatalf("got %+v and cursor %q, want only event %s and cursor 905", events, next, tc.id)
			}
			for k, v := range tc.want {
				if events[0].Outputs[k] != v {
					t.Errorf("%s = %v, want %v", k, events[0].Outputs[k], v)
				}
			}
			for _, out := range tc.trigger.OutputSchema() {
				if _, ok := events[0].Outputs[out.Key]; !ok {
					t.Errorf("declared output %q is missing", out.Key)
				}
			}

			if events, next, _ := tc.trigger.Poll(t.Context(), config, "905", creds); len(events) != 0 || next != "905" {
				t.Errorf("nothing new: %d events, cursor %q", len(events), next)
			}
		})
	}

	if want := "/repos/o/r/pulls/12"; !slices.Contains(*paths, want) {
		t.Errorf("pr_merged never asked %s for the base branch", want)
	}
}

func TestIssueEventTriggerErrors(t *testing.T) {
	transport, _ := routedGitHub(t, map[string]string{"/repos/o/r/issues/events": issueEvents})
	merged := github.PRMerged{Transport: transport}

	// The pull request lookup fails (404 here): the poll fails and the cursor does not move.
	if _, _, err := merged.Poll(t.Context(), node.Values{"repo": "o/r"}, "900", creds); err == nil {
		t.Error("want an error when the pull request cannot be read")
	}
	if _, _, err := (github.IssueAssigned{Transport: transport}).Poll(t.Context(), node.Values{"repo": "o/r"}, "", node.Credentials{}); err == nil {
		t.Error("polling without a token should fail")
	}
	if _, _, err := (github.ReviewRequested{}).Poll(t.Context(), node.Values{"repo": "o/r"}, "x", creds); err == nil {
		t.Error("an invalid cursor should fail")
	}
	if err := (github.IssueAssigned{}).ValidateConfig(node.Values{"repo": "o/r/x"}); err == nil {
		t.Error("an invalid repo should be rejected")
	}
}
