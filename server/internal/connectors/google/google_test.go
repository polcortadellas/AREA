package google_test

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/polcortadellas/AREA/server/internal/connectors/google"
	"github.com/polcortadellas/AREA/server/internal/node"
)

var creds = node.Credentials{AccessToken: "secret-token"}

type request struct {
	method, path, contentType string
	query                     url.Values
	body                      []byte
}

// fakeGoogle answers each path with replies[path] and status 200, or with the
// status and body of failWith for every path when it is set.
type fakeGoogle struct {
	replies  map[string]string
	failWith *struct {
		status int
		body   string
	}
	requests []request
}

func (f *fakeGoogle) transport(t *testing.T) http.RoundTripper {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		f.requests = append(f.requests, request{r.Method, r.URL.Path, r.Header.Get("Content-Type"), r.URL.Query(), body})
		if r.Header.Get("Authorization") != "Bearer secret-token" {
			t.Errorf("Authorization = %q", r.Header.Get("Authorization"))
		}
		w.Header().Set("Content-Type", "application/json")
		if f.failWith != nil {
			w.WriteHeader(f.failWith.status)
			_, _ = io.WriteString(w, f.failWith.body)
			return
		}
		reply, ok := f.replies[r.URL.Path]
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			_, _ = io.WriteString(w, `{"error": {"message": "Not Found", "status": "NOT_FOUND"}}`)
			return
		}
		_, _ = io.WriteString(w, reply)
	}))
	t.Cleanup(srv.Close)
	target, _ := url.Parse(srv.URL)
	return roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if !strings.HasSuffix(r.URL.Host, "googleapis.com") {
			t.Errorf("request to %s, want a googleapis.com host", r.URL.Host)
		}
		r = r.Clone(r.Context())
		r.URL.Scheme, r.URL.Host = target.Scheme, target.Host
		return http.DefaultTransport.RoundTrip(r)
	})
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

const messagesPath = "/gmail/v1/users/me/messages"

func message(id, date, from, subject string) string {
	return `{"id": "` + id + `", "snippet": "Hello ` + id + `", "internalDate": "` + date + `",
		"payload": {"headers": [{"name": "From", "value": "` + from + `"}, {"name": "Subject", "value": "` + subject + `"}]}}`
}

func TestNewGmail(t *testing.T) {
	fake := &fakeGoogle{replies: map[string]string{
		// Newest first, like Gmail.
		messagesPath:         `{"messages": [{"id": "m3"}, {"id": "m2"}, {"id": "m1"}]}`,
		messagesPath + "/m3": message("m3", "1765800003000", "Alice <alice@example.com>", "Invoice 3"),
		messagesPath + "/m2": message("m2", "1765800002000", "Alice <alice@example.com>", "Invoice 2"),
		messagesPath + "/m1": message("m1", "1765800001000", "Alice <alice@example.com>", "Invoice 1"),
	}}
	trigger := google.NewGmail{Transport: fake.transport(t)}
	config := node.Values{"query": "from:alice@example.com subject:invoice"}

	// First poll: only the newest message is read, to record the cursor.
	events, next, err := trigger.Poll(t.Context(), config, "", creds)
	if err != nil || len(events) != 0 || next != "1765800003000" {
		t.Fatalf("first poll: %d events, cursor %q, err %v", len(events), next, err)
	}
	if q := fake.requests[0].query; q.Get("maxResults") != "1" || !strings.Contains(q.Get("q"), "-in:sent") {
		t.Errorf("first list query = %v", q)
	}

	// m1 is the cursor itself, so only m2 and m3 fire, oldest first.
	fake.requests = nil
	events, next, err = trigger.Poll(t.Context(), config, "1765800001000", creds)
	if err != nil {
		t.Fatal(err)
	}
	if len(events) != 2 || events[0].ID != "m2" || events[1].ID != "m3" || next != "1765800003000" {
		t.Fatalf("got %+v, cursor %q; want m2 then m3, cursor 1765800003000", events, next)
	}
	q := fake.requests[0].query.Get("q")
	if !strings.HasPrefix(q, "from:alice@example.com subject:invoice ") || !strings.HasSuffix(q, " after:1765800001") {
		t.Errorf("search = %q", q)
	}
	want := node.Values{
		"from": "Alice <alice@example.com>", "subject": "Invoice 3", "snippet": "Hello m3",
		"date": time.UnixMilli(1765800003000).UTC().Format(time.RFC3339), "message_id": "m3",
		"url": "https://mail.google.com/mail/u/0/#all/m3",
	}
	for _, out := range trigger.OutputSchema() {
		if events[1].Outputs[out.Key] != want[out.Key] {
			t.Errorf("%s = %v, want %v", out.Key, events[1].Outputs[out.Key], want[out.Key])
		}
	}

	// Nothing new: Gmail lists no message.
	fake.replies[messagesPath] = `{"resultSizeEstimate": 0}`
	if events, next, err := trigger.Poll(t.Context(), config, next, creds); err != nil || len(events) != 0 || next != "1765800003000" {
		t.Errorf("empty result: %d events, cursor %q, err %v", len(events), next, err)
	}
	// First poll on an empty mailbox: the cursor starts now.
	now := time.UnixMilli(1765900000000)
	trigger.Now = func() time.Time { return now }
	if _, next, _ := trigger.Poll(t.Context(), config, "", creds); next != "1765900000000" {
		t.Errorf("first poll on an empty mailbox: cursor %q", next)
	}
}

func TestGoogleErrors(t *testing.T) {
	fake := &fakeGoogle{}
	gmail := google.NewGmail{Transport: fake.transport(t)}

	// An expired or revoked token, or an account linked before Gmail was added:
	// the user is told to link Google again, and it is not retried.
	for _, status := range []int{http.StatusUnauthorized, http.StatusForbidden} {
		fake.failWith = &struct {
			status int
			body   string
		}{status, `{"error": {"message": "Request had insufficient authentication scopes.", "status": "PERMISSION_DENIED"}}`}
		_, _, err := gmail.Poll(t.Context(), node.Values{}, "1", creds)
		if err == nil || !strings.Contains(err.Error(), "link Google again") {
			t.Errorf("%d: err = %v, want to link Google again", status, err)
		}
		if retry, _ := node.Retryable(err); retry {
			t.Errorf("%d should not be retried", status)
		}
	}

	fake.failWith = &struct {
		status int
		body   string
	}{http.StatusServiceUnavailable, `{"error": {"message": "Backend Error", "status": "UNAVAILABLE"}}`}
	_, err := google.SendGmail{Transport: fake.transport(t)}.Execute(t.Context(), node.Values{"to": "bob@example.com", "subject": "s", "body": "b"}, creds)
	if retry, _ := node.Retryable(err); err == nil || !retry {
		t.Errorf("503: err = %v, want a retryable error", err)
	}

	if _, _, err := gmail.Poll(t.Context(), node.Values{}, "", node.Credentials{}); err == nil {
		t.Error("polling without a token should fail")
	}
	if _, _, err := gmail.Poll(t.Context(), node.Values{}, "x", creds); err == nil {
		t.Error("an invalid cursor should fail")
	}
	if err := gmail.ValidateConfig(node.Values{"query": "from:{{ trigger.author }}"}); err == nil {
		t.Error("a query with {{ }} should be rejected")
	}
	if err := gmail.ValidateConfig(node.Values{}); err != nil {
		t.Errorf("an empty query is allowed: %v", err)
	}
}

func TestSendGmail(t *testing.T) {
	fake := &fakeGoogle{replies: map[string]string{messagesPath + "/send": `{"id": "sent-1"}`}}
	send := google.SendGmail{Transport: fake.transport(t)}

	out, err := send.Execute(t.Context(), node.Values{"to": "bob@example.com", "subject": "Café\nmenu", "body": "Hola, ¿qué tal?"}, creds)
	if err != nil {
		t.Fatal(err)
	}
	if out["message_id"] != "sent-1" {
		t.Errorf("outputs = %v", out)
	}
	var payload struct{ Raw string }
	_ = json.Unmarshal(fake.requests[0].body, &payload)
	raw, err := base64.URLEncoding.DecodeString(payload.Raw)
	if err != nil {
		t.Fatalf("raw is not base64url: %v", err)
	}
	head, body, _ := strings.Cut(string(raw), "\r\n\r\n")
	if !strings.Contains(head, "To: bob@example.com\r\n") {
		t.Errorf("headers = %q", head)
	}
	for line := range strings.SplitSeq(head, "\r\n") {
		if subject, ok := strings.CutPrefix(line, "Subject: "); ok {
			if decoded, _ := new(mime.WordDecoder).DecodeHeader(subject); decoded != "Café menu" {
				t.Errorf("subject = %q, want %q", decoded, "Café menu")
			}
		}
	}
	if text, _ := base64.StdEncoding.DecodeString(body); string(text) != "Hola, ¿qué tal?" {
		t.Errorf("body = %q", text)
	}

	for _, to := range []string{"", "Bob <bob@example.com>", "a@example.com, b@example.com", "{{ trigger.from }}"} {
		if err := send.ValidateConfig(node.Values{"to": to, "subject": "s", "body": "b"}); !errors.Is(err, node.ErrInvalidConfig) {
			t.Errorf("to %q was accepted", to)
		}
	}
	if _, err := send.Execute(t.Context(), node.Values{"to": "x\r\nBcc: y@example.com", "subject": "s", "body": "b"}, creds); err == nil {
		t.Error("a header injection in to was accepted")
	}
}

func TestCreateDriveFile(t *testing.T) {
	fake := &fakeGoogle{replies: map[string]string{
		"/upload/drive/v3/files": `{"id": "file-1", "webViewLink": "https://drive.google.com/file/d/file-1/view"}`,
	}}
	create := google.CreateDriveFile{Transport: fake.transport(t)}

	out, err := create.Execute(t.Context(), node.Values{"name": " report.txt ", "content": "Line 1\nLine 2"}, creds)
	if err != nil {
		t.Fatal(err)
	}
	if out["file_id"] != "file-1" || out["url"] != "https://drive.google.com/file/d/file-1/view" {
		t.Errorf("outputs = %v", out)
	}
	req := fake.requests[0]
	if req.method != http.MethodPost || req.query.Get("uploadType") != "multipart" {
		t.Errorf("request = %s %v", req.method, req.query)
	}
	mediaType, params, _ := mime.ParseMediaType(req.contentType)
	if mediaType != "multipart/related" {
		t.Fatalf("content type = %q", req.contentType)
	}
	r := multipart.NewReader(strings.NewReader(string(req.body)), params["boundary"])
	var parts []string
	for {
		p, err := r.NextPart()
		if err != nil {
			break
		}
		data, _ := io.ReadAll(p)
		parts = append(parts, string(data))
	}
	if len(parts) != 2 || parts[0] != `{"mimeType":"text/plain","name":"report.txt"}` || parts[1] != "Line 1\nLine 2" {
		t.Errorf("parts = %q", parts)
	}

	if _, err := create.Execute(t.Context(), node.Values{"name": "  ", "content": "x"}, creds); !errors.Is(err, node.ErrInvalidConfig) {
		t.Errorf("an empty name should fail: %v", err)
	}
	if err := create.ValidateConfig(node.Values{"name": "a.txt"}); err == nil {
		t.Error("content is required")
	}
}
