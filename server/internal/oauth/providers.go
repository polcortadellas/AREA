// Package oauth links third-party accounts (OAuth2 code flow with PKCE) and keeps their tokens fresh.
package oauth

import (
	"strings"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/endpoints"
)

type Provider struct {
	Config     oauth2.Config
	AuthParams []oauth2.AuthCodeOption
}

type providerSpec struct {
	name     string
	envKey   string
	endpoint oauth2.Endpoint
	scopes   []string
	params   []oauth2.AuthCodeOption
}

var providerSpecs = []providerSpec{
	{name: "github", envKey: "GITHUB", endpoint: endpoints.GitHub, scopes: []string{"repo", "read:user"}},
	{name: "spotify", envKey: "SPOTIFY", endpoint: endpoints.Spotify, scopes: []string{"user-library-read", "playlist-modify-public", "playlist-modify-private"}},
	// Without both params Google returns a refresh token only on the first consent.
	{
		name: "google", envKey: "GOOGLE", endpoint: endpoints.Google,
		scopes: []string{
			"openid", "email",
			"https://www.googleapis.com/auth/gmail.readonly",
			"https://www.googleapis.com/auth/gmail.send",
			"https://www.googleapis.com/auth/drive.file",
		},
		params: []oauth2.AuthCodeOption{oauth2.AccessTypeOffline, oauth2.SetAuthURLParam("prompt", "consent")},
	},
	// Notion has no scopes: the user picks the pages when linking. Its tokens never expire.
	{
		name: "notion", envKey: "NOTION",
		endpoint: oauth2.Endpoint{ //nolint:gosec // URLs, not credentials
			AuthURL:   "https://api.notion.com/v1/oauth/authorize",
			TokenURL:  "https://api.notion.com/v1/oauth/token",
			AuthStyle: oauth2.AuthStyleInHeader,
		},
		params: []oauth2.AuthCodeOption{oauth2.SetAuthURLParam("owner", "user")},
	},
}

// A provider is enabled only when both <NAME>_CLIENT_ID and <NAME>_CLIENT_SECRET are set.
func ProvidersFromEnv(getenv func(string) string, apiBaseURL string) map[string]Provider {
	base := strings.TrimRight(apiBaseURL, "/")
	providers := make(map[string]Provider, len(providerSpecs))
	for _, spec := range providerSpecs {
		id, secret := getenv(spec.envKey+"_CLIENT_ID"), getenv(spec.envKey+"_CLIENT_SECRET")
		if id == "" || secret == "" {
			continue
		}
		providers[spec.name] = Provider{
			Config: oauth2.Config{
				ClientID:     id,
				ClientSecret: secret,
				Endpoint:     spec.endpoint,
				RedirectURL:  base + callbackPath(spec.name),
				Scopes:       spec.scopes,
			},
			AuthParams: spec.params,
		}
	}
	return providers
}

func callbackPath(service string) string {
	return "/services/" + service + "/callback"
}

// GitHub separates granted scopes with commas.
func normalizeScopes(granted, fallback string) string {
	if fields := strings.Fields(strings.ReplaceAll(granted, ",", " ")); len(fields) > 0 {
		return strings.Join(fields, " ")
	}
	return fallback
}
