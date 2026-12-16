package spotify_test

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/polcortadellas/AREA/server/internal/connectors/spotify"
	"github.com/polcortadellas/AREA/server/internal/node"
)

var creds = node.Credentials{AccessToken: "secret-token"}

// fakeSpotify answers every request with status and reply, and records it.
type fakeSpotify struct {
	status        int
	reply         string
	method, path  string
	body          map[string]any
	authorization string
}

func (f *fakeSpotify) transport(t *testing.T) http.RoundTripper {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.method, f.path, f.authorization = r.Method, r.URL.RequestURI(), r.Header.Get("Authorization")
		f.body = nil
		data, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(data, &f.body)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(f.status)
		_, _ = io.WriteString(w, f.reply)
	}))
	t.Cleanup(srv.Close)
	target, _ := url.Parse(srv.URL)
	return roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "api.spotify.com" {
			t.Errorf("request to %s, want api.spotify.com", r.URL.Host)
		}
		r = r.Clone(r.Context())
		r.URL.Scheme, r.URL.Host = target.Scheme, target.Host
		return http.DefaultTransport.RoundTrip(r)
	})
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func saved(id, addedAt, name string) string {
	return `{"added_at": "` + addedAt + `", "track": {"id": "` + id + `", "name": "` + name + `",
		"artists": [{"name": "Rosalía"}, {"name": "Björk"}], "album": {"name": "Motomami"},
		"external_urls": {"spotify": "https://open.spotify.com/track/` + id + `"}}}`
}

const (
	trackA = "4uLU6hMCjMI75M1A2tKUQC"
	trackB = "7ouMYWpwJ422jRcDASZB7P"
	trackC = "0VjIjW4GlUZAMYd2vXMi3b"
)

func TestNewSavedTrack(t *testing.T) {
	// Newest first, like Spotify.
	fake := &fakeSpotify{status: http.StatusOK, reply: `{"items": [` +
		saved(trackC, "2026-12-16T10:00:03Z", "C") + `,` +
		saved(trackB, "2026-12-16T10:00:02Z", "B") + `,` +
		saved(trackA, "2026-12-16T10:00:01Z", "A") + `]}`}
	trigger := spotify.NewSavedTrack{Transport: fake.transport(t)}

	events, next, err := trigger.Poll(t.Context(), node.Values{}, "", creds)
	if err != nil || len(events) != 0 || next != "2026-12-16T10:00:03Z" {
		t.Fatalf("first poll: %d events, cursor %q, err %v", len(events), next, err)
	}
	if fake.path != "/v1/me/tracks?limit=50" || fake.authorization != "Bearer secret-token" {
		t.Errorf("request = %s, auth %q", fake.path, fake.authorization)
	}

	// A is the cursor itself, so B then C fire.
	events, next, err = trigger.Poll(t.Context(), node.Values{}, "2026-12-16T10:00:01Z", creds)
	if err != nil {
		t.Fatal(err)
	}
	if len(events) != 2 || events[0].Outputs["name"] != "B" || events[1].Outputs["name"] != "C" || next != "2026-12-16T10:00:03Z" {
		t.Fatalf("got %+v, cursor %q; want B then C, cursor 10:00:03", events, next)
	}
	want := node.Values{
		"name": "C", "artists": "Rosalía, Björk", "album": "Motomami",
		"track_id": trackC, "url": "https://open.spotify.com/track/" + trackC,
	}
	for _, out := range trigger.OutputSchema() {
		if events[1].Outputs[out.Key] != want[out.Key] {
			t.Errorf("%s = %v, want %v", out.Key, events[1].Outputs[out.Key], want[out.Key])
		}
	}
	if events[1].ID != trackC+"@2026-12-16T10:00:03Z" {
		t.Errorf("event ID = %q", events[1].ID)
	}

	// No liked songs yet: the first cursor is now, and later polls find nothing.
	fake.reply = `{"items": []}`
	trigger.Now = func() time.Time { return time.Date(2026, 12, 16, 12, 0, 0, 0, time.UTC) }
	if _, next, _ := trigger.Poll(t.Context(), node.Values{}, "", creds); next != "2026-12-16T12:00:00Z" {
		t.Errorf("first poll with no liked songs: cursor %q", next)
	}
	if events, next, _ := trigger.Poll(t.Context(), node.Values{}, "2026-12-16T12:00:00Z", creds); len(events) != 0 || next != "2026-12-16T12:00:00Z" {
		t.Errorf("nothing new: %d events, cursor %q", len(events), next)
	}
}

func TestAddToPlaylist(t *testing.T) {
	fake := &fakeSpotify{status: http.StatusCreated, reply: `{"snapshot_id": "snap-1"}`}
	add := spotify.AddToPlaylist{Transport: fake.transport(t)}
	playlist := "37i9dQZF1DXcBWIGoYBM5M"

	inputs := []node.Values{
		{"playlist": playlist, "track": trackA},
		{"playlist": "spotify:playlist:" + playlist, "track": "spotify:track:" + trackA},
		{"playlist": "https://open.spotify.com/playlist/" + playlist + "?si=abc", "track": "https://open.spotify.com/track/" + trackA},
	}
	for _, in := range inputs {
		out, err := add.Execute(t.Context(), in, creds)
		if err != nil {
			t.Fatalf("%v: %v", in, err)
		}
		uris, _ := fake.body["uris"].([]any)
		if fake.method != http.MethodPost || fake.path != "/v1/playlists/"+playlist+"/items" ||
			len(uris) != 1 || uris[0] != "spotify:track:"+trackA || out["snapshot_id"] != "snap-1" {
			t.Errorf("%v: %s %s %v -> %v", in, fake.method, fake.path, fake.body, out)
		}
	}

	// The ID goes into the URL path, so anything else is refused before a call.
	for _, bad := range []string{"", "../me", playlist + "/../../me", "https://evil.example/playlist/" + playlist, "spotify:track:" + playlist} {
		if err := add.ValidateConfig(node.Values{"playlist": bad, "track": trackA}); !errors.Is(err, node.ErrInvalidConfig) {
			t.Errorf("playlist %q was accepted", bad)
		}
	}
	if err := add.ValidateConfig(node.Values{"playlist": playlist, "track": "{{ trigger.track_id }}"}); err != nil {
		t.Errorf("a reference is checked once resolved: %v", err)
	}
	if _, err := add.Execute(t.Context(), node.Values{"playlist": playlist, "track": "not a track"}, creds); !errors.Is(err, node.ErrInvalidConfig) {
		t.Errorf("a resolved track is checked again: %v", err)
	}
}

func TestSpotifyErrors(t *testing.T) {
	fake := &fakeSpotify{}
	trigger := spotify.NewSavedTrack{Transport: fake.transport(t)}

	// Development Mode: an account that is not in User Management.
	fake.status, fake.reply = http.StatusForbidden, `{"error": {"status": 403, "message": "User not registered in the Developer Dashboard"}}`
	_, _, err := trigger.Poll(t.Context(), node.Values{}, "", creds)
	if err == nil || !strings.Contains(err.Error(), "User Management") {
		t.Errorf("403 outside the allowlist: err = %v", err)
	}
	if retry, _ := node.Retryable(err); retry {
		t.Error("403 should not be retried")
	}

	// The app owner has no Premium: Spotify answers in plain text.
	fake.status, fake.reply = http.StatusForbidden, "Active premium subscription required for the owner of the app."
	if _, _, err := trigger.Poll(t.Context(), node.Values{}, "", creds); err == nil || !strings.Contains(err.Error(), "needs an active Premium") {
		t.Errorf("403 without Premium: err = %v", err)
	}

	fake.status, fake.reply = http.StatusUnauthorized, `{"error": {"status": 401, "message": "The access token expired"}}`
	if _, _, err := trigger.Poll(t.Context(), node.Values{}, "", creds); err == nil || !strings.Contains(err.Error(), "link Spotify again") {
		t.Errorf("401: err = %v", err)
	}

	fake.status, fake.reply = http.StatusTooManyRequests, `{"error": {"status": 429, "message": "API rate limit exceeded"}}`
	if _, _, err := trigger.Poll(t.Context(), node.Values{}, "", creds); err == nil {
		t.Error("429 should fail")
	} else if retry, _ := node.Retryable(err); !retry {
		t.Errorf("429 should be retried: %v", err)
	}

	if _, _, err := trigger.Poll(t.Context(), node.Values{}, "", node.Credentials{}); err == nil {
		t.Error("polling without a token should fail")
	}
	if _, _, err := trigger.Poll(t.Context(), node.Values{}, "yesterday", creds); err == nil {
		t.Error("an invalid cursor should fail")
	}
}
