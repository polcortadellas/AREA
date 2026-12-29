package github_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/polcortadellas/AREA/server/internal/connectors/github"
	"github.com/polcortadellas/AREA/server/internal/node"
)

func TestOpenIssuesSummary(t *testing.T) {
	fake := &fakeGitHub{status: http.StatusOK, reply: `[
		{"number": 9, "title": "Login fails", "html_url": "https://github.com/o/r/issues/9"},
		{"number": 8, "title": "A pull request", "html_url": "https://github.com/o/r/pull/8", "pull_request": {}},
		{"number": 7, "title": "Typo", "html_url": "https://github.com/o/r/issues/7"}]`}
	out, err := github.OpenIssuesSummary{Transport: fake.transport(t)}.Execute(t.Context(), node.Values{"repo": "o/r"}, creds)
	if err != nil {
		t.Fatal(err)
	}
	if fake.method != http.MethodGet || fake.path != "/repos/o/r/issues" || fake.query.Get("state") != "open" {
		t.Errorf("request = %s %s %v", fake.method, fake.path, fake.query)
	}
	want := "2 open issues in o/r:\n#9 Login fails - https://github.com/o/r/issues/9\n#7 Typo - https://github.com/o/r/issues/7"
	if out["count"] != float64(2) || out["summary"] != want {
		t.Errorf("outputs = %v, want 2 and %q", out, want)
	}

	fake.reply = `[]`
	out, err = github.OpenIssuesSummary{Transport: fake.transport(t)}.Execute(t.Context(), node.Values{"repo": "o/r"}, creds)
	if err != nil || out["count"] != float64(0) || out["summary"] != "No open issues in o/r." {
		t.Errorf("no issues: %v, %v", out, err)
	}
}

// 150 issues need two pages, and only some of them fit in the text.
func TestOpenIssuesSummaryReadsEveryPageAndIsCut(t *testing.T) {
	var pages []string
	transport := roundTripFunc(func(r *http.Request) (*http.Response, error) {
		page := r.URL.Query().Get("page")
		pages = append(pages, page)
		first, n := 150, 100
		if page == "2" {
			first, n = 50, 50
		}
		batch := make([]map[string]any, n)
		for i := range batch {
			batch[i] = map[string]any{"number": first - i, "title": "Añadir ñ", "html_url": fmt.Sprintf("https://github.com/o/r/issues/%d", first-i)}
		}
		data, _ := json.Marshal(batch)
		return &http.Response{StatusCode: http.StatusOK, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(string(data)))}, nil
	})
	out, err := github.OpenIssuesSummary{Transport: transport}.Execute(t.Context(), node.Values{"repo": "o/r"}, creds)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(pages, ",") != "1,2" || out["count"] != float64(150) {
		t.Errorf("pages %v, count %v, want 1,2 and 150", pages, out["count"])
	}
	text, _ := out["summary"].(string)
	if n := len([]rune(text)); n > 1900 || n < 1700 {
		t.Errorf("the summary has %d characters, want it close to 1900 and not above", n)
	}
	lines := strings.Split(text, "\n")
	shown := len(lines) - 2
	if last := lines[len(lines)-1]; last != fmt.Sprintf("…and %d more.", 150-shown) {
		t.Errorf("last line = %q with %d issues shown", last, shown)
	}
	if want := fmt.Sprintf("/issues/%d", 151-shown); !strings.HasSuffix(lines[shown], want) {
		t.Errorf("the last issue shown was cut: %q", lines[shown])
	}
}

func TestOpenIssuesSummaryErrors(t *testing.T) {
	fake := &fakeGitHub{status: http.StatusNotFound, reply: `{"message": "Not Found"}`}
	list := github.OpenIssuesSummary{Transport: fake.transport(t)}
	if _, err := list.Execute(t.Context(), node.Values{"repo": "o/r"}, creds); err == nil || !strings.Contains(err.Error(), "404 Not Found") {
		t.Errorf("err = %v, want GitHub's message", err)
	}
	if _, err := list.Execute(t.Context(), node.Values{"repo": "o/r"}, node.Credentials{}); err == nil {
		t.Error("listing without a token should fail")
	}
	if _, err := list.Execute(t.Context(), node.Values{"repo": "o/../x"}, creds); !errors.Is(err, node.ErrInvalidConfig) {
		t.Errorf("a resolved repo is not checked again: %v", err)
	}
	if err := list.ValidateConfig(node.Values{"repo": "o/r/x"}); !errors.Is(err, node.ErrInvalidConfig) {
		t.Errorf("an invalid repo should be rejected at save time: %v", err)
	}
	if err := list.ValidateConfig(node.Values{"repo": "{{ trigger.repo }}"}); err != nil {
		t.Errorf("a reference is checked once resolved, not at save time: %v", err)
	}
}
