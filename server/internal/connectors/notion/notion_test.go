package notion_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/polcortadellas/AREA/server/internal/connectors/notion"
	"github.com/polcortadellas/AREA/server/internal/node"
)

var creds = node.Credentials{AccessToken: "secret-token"}

const (
	dbID   = "1c2b3a4d5e6f40718293a4b5c6d7e8f9"
	dbDash = "1c2b3a4d-5e6f-4071-8293-a4b5c6d7e8f9"
)

type request struct {
	method, path string
	body         map[string]any
}

// fakeNotion answers each path with a status and a body, and records the requests.
type fakeNotion struct {
	replies  map[string]reply
	requests []request
}

type reply struct {
	status int
	body   string
}

func (f *fakeNotion) transport(t *testing.T) http.RoundTripper {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Notion-Version") == "" {
			t.Error("request without Notion-Version")
		}
		if r.Header.Get("Authorization") != "Bearer secret-token" {
			t.Errorf("Authorization = %q", r.Header.Get("Authorization"))
		}
		req := request{method: r.Method, path: r.URL.Path}
		data, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(data, &req.body)
		f.requests = append(f.requests, req)

		rep, ok := f.replies[r.Method+" "+r.URL.Path]
		if !ok {
			rep = reply{http.StatusNotFound, `{"object": "error", "code": "object_not_found"}`}
		}
		w.Header().Set("Content-Type", "application/json")
		if rep.status == http.StatusTooManyRequests {
			w.Header().Set("Retry-After", "3")
		}
		w.WriteHeader(rep.status)
		_, _ = io.WriteString(w, rep.body)
	}))
	t.Cleanup(srv.Close)
	target, _ := url.Parse(srv.URL)
	return roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "api.notion.com" {
			t.Errorf("request to %s, want api.notion.com", r.URL.Host)
		}
		r = r.Clone(r.Context())
		r.URL.Scheme, r.URL.Host = target.Scheme, target.Host
		return http.DefaultTransport.RoundTrip(r)
	})
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func pageJSON(id, created, title string) string {
	return `{"object": "page", "id": "` + id + `", "url": "https://www.notion.so/` + id + `",
		"created_time": "` + created + `", "created_by": {"id": "user-1"},
		"properties": {"Status": {"type": "select"}, "Nombre": {"type": "title", "title": [{"plain_text": "` + title + `"}]}}}`
}

func query(pages ...string) reply {
	return reply{http.StatusOK, `{"results": [` + strings.Join(pages, ",") + `]}`}
}

func poll(t *testing.T, f *fakeNotion, cursor string) ([]node.Event, string, error) {
	t.Helper()
	trigger := notion.NewPage{Transport: f.transport(t)}
	return trigger.Poll(context.Background(), node.Values{"database": "https://www.notion.so/team/Log-" + dbID + "?v=abc"}, cursor, creds)
}

func TestNewPage(t *testing.T) {
	queryPath := "POST /v1/databases/" + dbID + "/query"
	f := &fakeNotion{replies: map[string]reply{
		queryPath:              query(pageJSON("p2", "2026-12-26T10:05:00.000Z", "Second"), pageJSON("p1", "2026-12-26T10:05:00.000Z", "First")),
		"GET /v1/users/user-1": {http.StatusOK, `{"name": "Edu"}`},
	}}

	events, cursor, err := poll(t, f, "")
	if err != nil || len(events) != 0 {
		t.Fatalf("first poll: %v events, err %v; it must only record the cursor", len(events), err)
	}
	if body := f.requests[0].body; body["sorts"] == nil {
		t.Errorf("query body %v is not sorted by created_time", body)
	}

	// p3 is created in the same minute as p1 and p2, which Notion rounds down to.
	f.replies[queryPath] = query(pageJSON("p3", "2026-12-26T10:05:00.000Z", "Third"), pageJSON("p2", "2026-12-26T10:05:00.000Z", "Second"), pageJSON("p1", "2026-12-26T10:05:00.000Z", "First"))
	events, cursor, err = poll(t, f, cursor)
	if err != nil || len(events) != 1 {
		t.Fatalf("second poll: %d events, err %v, want only p3", len(events), err)
	}
	got := events[0]
	if got.ID != "p3" || got.Outputs["title"] != "Third" || got.Outputs["author"] != "Edu" ||
		got.Outputs["url"] != "https://www.notion.so/p3" || got.Outputs["created_time"] != "2026-12-26T10:05:00Z" {
		t.Errorf("event = %+v", got)
	}

	f.replies[queryPath] = query(pageJSON("p4", "2026-12-26T10:07:00.000Z", "Fourth"), pageJSON("p3", "2026-12-26T10:05:00.000Z", "Third"))
	events, cursor, err = poll(t, f, cursor)
	if err != nil || len(events) != 1 || events[0].ID != "p4" {
		t.Fatalf("third poll: %+v, err %v, want only p4", events, err)
	}
	if cursor != "2026-12-26T10:07:00Z p4" {
		t.Errorf("cursor = %q", cursor)
	}
}

func TestNewPageEmptyDatabase(t *testing.T) {
	f := &fakeNotion{replies: map[string]reply{"POST /v1/databases/" + dbID + "/query": query()}}
	_, cursor, err := poll(t, f, "")
	if err != nil {
		t.Fatal(err)
	}
	events, _, err := poll(t, f, cursor)
	if err != nil || len(events) != 0 {
		t.Errorf("empty database: %d events, err %v", len(events), err)
	}
}

// Without the "read user information" capability the author is the user ID.
func TestNewPageAuthorFallsBackToID(t *testing.T) {
	f := &fakeNotion{replies: map[string]reply{
		"POST /v1/databases/" + dbID + "/query": query(pageJSON("p1", "2026-12-26T10:05:00.000Z", "First")),
		"GET /v1/users/user-1":                  {http.StatusForbidden, `{"code": "restricted_resource"}`},
	}}
	events, _, err := poll(t, f, "2026-12-26T10:00:00Z ")
	if err != nil || len(events) != 1 || events[0].Outputs["author"] != "user-1" {
		t.Errorf("events %+v, err %v", events, err)
	}
}

func TestAPIErrors(t *testing.T) {
	cases := map[string]struct {
		status    int
		want      string
		retryable bool
	}{
		"401 asks to link again":       {http.StatusUnauthorized, "link Notion again", false},
		"404 asks to share the db":     {http.StatusNotFound, "share it with the AREA integration", false},
		"429 is retried":               {http.StatusTooManyRequests, "429", true},
		"502 is retried":               {http.StatusBadGateway, "502", true},
		"400 is shown and not retried": {http.StatusBadRequest, "body failed validation", false},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			f := &fakeNotion{replies: map[string]reply{
				"POST /v1/databases/" + dbID + "/query": {tc.status, `{"object": "error", "message": "body failed validation"}`},
			}}
			_, _, err := poll(t, f, "")
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("err = %v, want it to mention %q", err, tc.want)
			}
			if retry, _ := node.Retryable(err); retry != tc.retryable {
				t.Errorf("retryable = %v, want %v", retry, tc.retryable)
			}
			if strings.Contains(err.Error(), "secret-token") {
				t.Error("the error shows the token")
			}
		})
	}
}

func TestCreatePage(t *testing.T) {
	f := &fakeNotion{replies: map[string]reply{
		"GET /v1/databases/" + dbID: {http.StatusOK, `{"properties": {"Tags": {"type": "multi_select"}, "Nombre": {"type": "title"}}}`},
		"POST /v1/pages":            {http.StatusOK, `{"id": "new-page", "url": "https://www.notion.so/new-page"}`},
	}}
	reaction := notion.CreatePage{Transport: f.transport(t)}
	out, err := reaction.Execute(context.Background(), node.Values{
		"database": dbDash, "title": "PR #12 merged\n", "text": "Merged by edu\n\nhttps://github.com/x/y/pull/12",
	}, creds)
	if err != nil {
		t.Fatal(err)
	}
	if out["page_id"] != "new-page" || out["url"] != "https://www.notion.so/new-page" {
		t.Errorf("outputs = %v", out)
	}

	body := f.requests[1].body
	parent, _ := body["parent"].(map[string]any)
	if parent["database_id"] != dbID {
		t.Errorf("parent = %v", parent)
	}
	title, _ := json.Marshal(body["properties"])
	if !strings.Contains(string(title), `"Nombre":{"title":[{"text":{"content":"PR #12 merged"}`) {
		t.Errorf("properties = %s, want the title in the Nombre column", title)
	}
	if children, _ := body["children"].([]any); len(children) != 2 {
		t.Errorf("children = %v, want one paragraph per non-empty line", body["children"])
	}
}

func TestCreatePageNotShared(t *testing.T) {
	f := &fakeNotion{replies: map[string]reply{}}
	reaction := notion.CreatePage{Transport: f.transport(t)}
	_, err := reaction.Execute(context.Background(), node.Values{"database": dbID, "title": "x"}, creds)
	if retry, _ := node.Retryable(err); err == nil || !strings.Contains(err.Error(), "share it") || retry {
		t.Errorf("err = %v, want a not-retried error asking to share the database", err)
	}
}

func TestNotLinked(t *testing.T) {
	_, err := notion.CreatePage{}.Execute(context.Background(), node.Values{"database": dbID, "title": "x"}, node.Credentials{})
	if err == nil || !strings.Contains(err.Error(), "not linked") {
		t.Errorf("err = %v", err)
	}
}

func TestValidateConfig(t *testing.T) {
	cases := []struct {
		database string
		ok       bool
	}{
		{dbID, true},
		{dbDash, true},
		{strings.ToUpper(dbID), true},
		{"https://www.notion.so/team/Log-" + dbID + "?v=0123456789abcdef0123456789abcdef", true},
		{"https://www.notion.so/" + dbID, true},
		{"{{ trigger.database }}", true},
		{"", false},
		{"not-an-id", false},
		{dbID + "ff", false},
		{"https://example.com/x", false},
	}
	for _, tc := range cases {
		for _, check := range []struct {
			n   interface{ ValidateConfig(node.Values) error }
			cfg node.Values
		}{
			{notion.NewPage{}, node.Values{"database": tc.database}},
			{notion.CreatePage{}, node.Values{"database": tc.database, "title": "t"}},
		} {
			n := check.n
			err := n.ValidateConfig(check.cfg)
			if (err == nil) != tc.ok {
				t.Errorf("%T database %q: err %v, want ok %v", n, tc.database, err, tc.ok)
			}
			if err != nil && tc.database != "" && !errors.Is(err, node.ErrInvalidConfig) {
				t.Errorf("%q: %v is not ErrInvalidConfig", tc.database, err)
			}
		}
	}
}
