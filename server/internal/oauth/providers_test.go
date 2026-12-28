package oauth

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

func TestProvidersFromEnvOnlyIncludesConfiguredProviders(t *testing.T) {
	env := map[string]string{
		"GITHUB_CLIENT_ID":     "gh-id",
		"GITHUB_CLIENT_SECRET": "gh-secret",
		"GOOGLE_CLIENT_ID":     "google-id",
	}

	got := ProvidersFromEnv(func(k string) string { return env[k] }, "http://localhost:8080/")

	if len(got) != 1 {
		t.Fatalf("got %d providers, want only github", len(got))
	}
	gh := got["github"].Config
	if gh.ClientID != "gh-id" || gh.ClientSecret != "gh-secret" || gh.RedirectURL != "http://localhost:8080/services/github/callback" {
		t.Errorf("github config = %+v", gh)
	}
}

func TestGoogleAsksForARefreshToken(t *testing.T) {
	env := map[string]string{"GOOGLE_CLIENT_ID": "id", "GOOGLE_CLIENT_SECRET": "secret"}
	google := ProvidersFromEnv(func(k string) string { return env[k] }, "http://localhost:8080")["google"]

	u, err := url.Parse(google.Config.AuthCodeURL("s", google.AuthParams...))

	if err != nil || u.Query().Get("access_type") != "offline" || u.Query().Get("prompt") != "consent" {
		t.Errorf("consent URL %v lacks access_type=offline and prompt=consent", u)
	}
}

// Notion wants owner=user and the client credentials in a Basic header.
func TestNotionProvider(t *testing.T) {
	env := map[string]string{"NOTION_CLIENT_ID": "id", "NOTION_CLIENT_SECRET": "secret"}
	notion := ProvidersFromEnv(func(k string) string { return env[k] }, "http://localhost:8080")["notion"]

	u, err := url.Parse(notion.Config.AuthCodeURL("s", notion.AuthParams...))
	if err != nil || u.Host != "api.notion.com" || u.Query().Get("owner") != "user" {
		t.Errorf("consent URL %v lacks owner=user", u)
	}

	var user, pass string
	var basic bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, pass, basic = r.BasicAuth()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"access_token": "tok", "token_type": "bearer", "workspace_id": "w"}`))
	}))
	defer srv.Close()
	cfg := notion.Config
	cfg.Endpoint.TokenURL = srv.URL
	tok, err := cfg.Exchange(context.Background(), "code")
	if err != nil {
		t.Fatal(err)
	}
	if !basic || user != "id" || pass != "secret" {
		t.Errorf("token request auth = %q %q (basic %v), want the client credentials in a Basic header", user, pass, basic)
	}
	if !tok.Expiry.IsZero() {
		t.Errorf("Notion tokens do not expire, got expiry %v", tok.Expiry)
	}
}

func TestNormalizeScopes(t *testing.T) {
	tests := []struct{ in, fallback, want string }{
		{"repo,read:user", "", "repo read:user"},
		{" openid  email ", "", "openid email"},
		{"", "repo read:user", "repo read:user"},
	}
	for _, tt := range tests {
		if got := normalizeScopes(tt.in, tt.fallback); got != tt.want {
			t.Errorf("normalizeScopes(%q, %q) = %q, want %q", tt.in, tt.fallback, got, tt.want)
		}
	}
}
