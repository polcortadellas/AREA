package github_test

import (
	"errors"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/polcortadellas/AREA/server/internal/connectors/github"
	"github.com/polcortadellas/AREA/server/internal/node"
)

func TestCreateIssue(t *testing.T) {
	fake := &fakeGitHub{status: http.StatusCreated, reply: `{"number": 42, "html_url": "https://github.com/o/r/issues/42"}`}
	out, err := github.CreateIssue{Transport: fake.transport(t)}.Execute(t.Context(), node.Values{
		"repo":   "o/r",
		"title":  strings.Repeat("t", 300),
		"body":   "From AREA",
		"labels": " bug, ,urgent ",
	}, creds)
	if err != nil {
		t.Fatal(err)
	}
	if fake.method != http.MethodPost || fake.path != "/repos/o/r/issues" {
		t.Errorf("request = %s %s", fake.method, fake.path)
	}
	if title, _ := fake.body["title"].(string); len([]rune(title)) != 256 {
		t.Errorf("title has %d characters, want it cut at 256", len([]rune(title)))
	}
	labels, _ := fake.body["labels"].([]any)
	if !slices.Equal(labels, []any{"bug", "urgent"}) || fake.body["body"] != "From AREA" {
		t.Errorf("body sent = %v", fake.body)
	}
	if out["number"] != float64(42) || out["url"] != "https://github.com/o/r/issues/42" {
		t.Errorf("outputs = %v", out)
	}

	// No labels: the field is left out, so GitHub does not clear anything.
	if _, err := (github.CreateIssue{Transport: fake.transport(t)}).Execute(t.Context(), node.Values{"repo": "o/r", "title": "x"}, creds); err != nil {
		t.Fatal(err)
	}
	if _, has := fake.body["labels"]; has {
		t.Errorf("labels sent without being set: %v", fake.body)
	}
}

func TestCreateIssueErrors(t *testing.T) {
	fake := &fakeGitHub{status: http.StatusGone, reply: `{"message": "Issues are disabled for this repo"}`}
	create := github.CreateIssue{Transport: fake.transport(t)}

	_, err := create.Execute(t.Context(), node.Values{"repo": "o/r", "title": "x"}, creds)
	if err == nil || !strings.Contains(err.Error(), "Issues are disabled") {
		t.Errorf("err = %v, want GitHub's message", err)
	}
	if _, err := create.Execute(t.Context(), node.Values{"repo": "o/../x", "title": "x"}, creds); !errors.Is(err, node.ErrInvalidConfig) {
		t.Errorf("a resolved repo is not checked again: %v", err)
	}
	if _, err := create.Execute(t.Context(), node.Values{"repo": "o/r", "title": "  "}, creds); !errors.Is(err, node.ErrInvalidConfig) {
		t.Errorf("an empty title should fail: %v", err)
	}
	if _, err := create.Execute(t.Context(), node.Values{"repo": "o/r", "title": "x"}, node.Credentials{}); err == nil {
		t.Error("creating an issue without a token should fail")
	}

	if err := create.ValidateConfig(node.Values{"repo": "o/r/x", "title": "x"}); err == nil {
		t.Error("an invalid repo should be rejected at save time")
	}
	if err := create.ValidateConfig(node.Values{"repo": "{{ trigger.repo }}", "title": "x"}); err != nil {
		t.Errorf("a reference is checked once resolved, not at save time: %v", err)
	}
}

func TestCreateIssueLoop(t *testing.T) {
	newIssue := node.WorkflowNode{ID: "watch", Kind: node.KindTrigger, Type: "github.new_issue", Config: node.Values{"repo": "o/r"}}
	newPR := node.WorkflowNode{ID: "watch", Kind: node.KindTrigger, Type: "github.new_pr", Config: node.Values{"repo": "o/r"}}

	cases := []struct {
		name    string
		trigger node.WorkflowNode
		repo    string
		loop    bool
	}{
		{"same repo", newIssue, "o/r", true},
		{"same repo, other case", newIssue, " O/R ", true},
		{"trigger.repo", newIssue, "{{ trigger.repo }}", true},
		{"trigger repo by node id", newIssue, "{{watch.repo}}", true},
		{"other repo", newIssue, "o/other", false},
		{"other reference", newIssue, "{{ trigger.author }}/r", false},
		{"new_pr does not loop", newPR, "o/r", false},
	}
	for _, tc := range cases {
		err := github.CreateIssue{}.CheckLoop(tc.trigger, node.Values{"repo": tc.repo, "title": "x"})
		if (err != nil) != tc.loop {
			t.Errorf("%s: err = %v, want loop %v", tc.name, err, tc.loop)
		}
	}
}
