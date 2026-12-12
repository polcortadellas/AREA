// Package sso signs users in with Google OpenID Connect. GitHub is never a
// sign-in identity: it offers OAuth2 but not OIDC, so package oauth only links
// it as a service.
package sso

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/redis/go-redis/v9"
	"golang.org/x/oauth2"

	"github.com/polcortadellas/AREA/server/internal/auth"
)

const (
	providerTimeout = 10 * time.Second
	callbackPath    = "/auth/google/callback"
	// webCallbackPath is the web client's page that finishes the sign-in.
	webCallbackPath = "/auth/google/callback"
)

// Error codes sent to the web client as ?error=.
const (
	errAccessDenied  = "access_denied"
	errUnverified    = "unverified_email"
	errBadState      = "invalid_state"
	errNotConfigured = "not_configured"
	errFailed        = "oidc_failed"
)

type Endpoints struct {
	Issuer, AuthURL, TokenURL, JWKSURL string
}

// GoogleEndpoints are fixed rather than discovered, so the API starts without
// reaching Google. They are public URLs, not credentials.
var GoogleEndpoints = Endpoints{ //nolint:gosec
	Issuer:   "https://accounts.google.com",
	AuthURL:  "https://accounts.google.com/o/oauth2/v2/auth",
	TokenURL: "https://oauth2.googleapis.com/token",
	JWKSURL:  "https://www.googleapis.com/oauth2/v3/certs",
}

type Config struct {
	ClientID     string
	ClientSecret string
	// APIBaseURL is the API as seen from the browser; Google redirects there.
	APIBaseURL string
	WebBaseURL string
	Endpoints  Endpoints
}

// Sessions finds or creates the account of a Google identity and starts its session.
type Sessions interface {
	SignInWithGoogle(ctx context.Context, id auth.GoogleIdentity) (string, time.Duration, error)
	SetSession(w http.ResponseWriter, token string, ttl time.Duration)
}

type Google struct {
	oauth      *oauth2.Config // nil when GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is unset
	verifier   *oidc.IDTokenVerifier
	states     *redis.Client
	sessions   Sessions
	webBaseURL string
	// The binding cookie is Secure whenever the API is served over HTTPS.
	secureCookie bool
	client       *http.Client
}

func NewGoogle(cfg Config, states *redis.Client, sessions Sessions) *Google {
	g := &Google{
		states:       states,
		sessions:     sessions,
		webBaseURL:   strings.TrimRight(cfg.WebBaseURL, "/"),
		secureCookie: strings.HasPrefix(cfg.APIBaseURL, "https://"),
		client:       &http.Client{Timeout: providerTimeout},
	}
	if cfg.ClientID == "" || cfg.ClientSecret == "" {
		return g
	}
	e := cfg.Endpoints
	provider := (&oidc.ProviderConfig{IssuerURL: e.Issuer, AuthURL: e.AuthURL, TokenURL: e.TokenURL, JWKSURL: e.JWKSURL}).
		NewProvider(oidc.ClientContext(context.Background(), g.client))
	g.oauth = &oauth2.Config{
		ClientID:     cfg.ClientID,
		ClientSecret: cfg.ClientSecret,
		Endpoint:     provider.Endpoint(),
		RedirectURL:  strings.TrimRight(cfg.APIBaseURL, "/") + callbackPath,
		Scopes:       []string{oidc.ScopeOpenID, "email"},
	}
	g.verifier = provider.Verifier(&oidc.Config{ClientID: cfg.ClientID})
	return g
}

func (g *Google) Configured() bool {
	return g.oauth != nil
}

func (g *Google) Routes(mux auth.Router) {
	mux.HandleFunc("GET /auth/google/start", g.handleStart)
	mux.HandleFunc("GET "+callbackPath, g.handleCallback)
}

// handleStart remembers the PKCE verifier and the nonce under a random state
// and sends the browser to Google's consent page.
func (g *Google) handleStart(w http.ResponseWriter, r *http.Request) {
	if !g.Configured() {
		g.backToWeb(w, r, errNotConfigured)
		return
	}
	state, binding, nonce, verifier := randomToken(), randomToken(), randomToken(), oauth2.GenerateVerifier()
	pending := pendingSignIn{Verifier: verifier, Nonce: nonce, BindingHash: sha256Hex(binding)}
	if err := g.saveState(r.Context(), state, pending); err != nil {
		slog.Error("sso: start", "err", err)
		g.backToWeb(w, r, errFailed)
		return
	}
	g.setBinding(w, binding, int(stateTTL.Seconds()))
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, g.oauth.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier), oidc.Nonce(nonce)), http.StatusFound)
}

// handleCallback is reached by the browser coming back from Google. The state
// and the binding cookie prove this browser started the sign-in; the ID token
// is then checked before any account is touched.
func (g *Google) handleCallback(w http.ResponseWriter, r *http.Request) {
	if !g.Configured() {
		g.backToWeb(w, r, errNotConfigured)
		return
	}
	q := r.URL.Query()
	pending, err := g.takeState(r.Context(), q.Get("state"))
	if err != nil && !errors.Is(err, errInvalidState) {
		slog.Error("sso: callback", "err", err)
		g.backToWeb(w, r, errFailed)
		return
	}
	if err != nil || !bindingMatches(r, pending.BindingHash) {
		g.backToWeb(w, r, errBadState)
		return
	}
	g.setBinding(w, "", -1)

	if e := q.Get("error"); e != "" {
		g.backToWeb(w, r, googleError(e))
		return
	}
	identity, err := g.identify(r.Context(), q.Get("code"), pending)
	if err != nil {
		slog.Warn("sso: google sign-in refused", "err", err)
		g.backToWeb(w, r, errFailed)
		return
	}
	token, ttl, err := g.sessions.SignInWithGoogle(r.Context(), identity)
	switch {
	case errors.Is(err, auth.ErrGoogleEmailNotVerified):
		g.backToWeb(w, r, errUnverified)
		return
	case err != nil:
		slog.Warn("sso: google sign-in failed", "err", err)
		g.backToWeb(w, r, errFailed)
		return
	}
	g.sessions.SetSession(w, token, ttl)
	g.backToWeb(w, r, "")
}

// identify exchanges the code with the PKCE verifier and checks the ID token:
// signature against Google's keys, issuer, audience, expiry and nonce.
func (g *Google) identify(ctx context.Context, code string, p pendingSignIn) (auth.GoogleIdentity, error) {
	if code == "" {
		return auth.GoogleIdentity{}, errors.New("no authorization code")
	}
	ctx = context.WithValue(ctx, oauth2.HTTPClient, g.client)
	tok, err := g.oauth.Exchange(ctx, code, oauth2.VerifierOption(p.Verifier))
	if err != nil {
		return auth.GoogleIdentity{}, fmt.Errorf("code exchange: %w", describe(err))
	}
	raw, _ := tok.Extra("id_token").(string)
	if raw == "" {
		return auth.GoogleIdentity{}, errors.New("no id_token in the token response")
	}
	idToken, err := g.verifier.Verify(ctx, raw)
	if err != nil {
		return auth.GoogleIdentity{}, fmt.Errorf("id token: %w", err)
	}
	if subtle.ConstantTimeCompare([]byte(idToken.Nonce), []byte(p.Nonce)) != 1 {
		return auth.GoogleIdentity{}, errors.New("id token: nonce does not match")
	}
	var claims struct {
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
	}
	if err := idToken.Claims(&claims); err != nil {
		return auth.GoogleIdentity{}, fmt.Errorf("id token claims: %w", err)
	}
	return auth.GoogleIdentity{Subject: idToken.Subject, Email: claims.Email, EmailVerified: claims.EmailVerified}, nil
}

// describe keeps the token endpoint's response body out of the logs.
func describe(err error) error {
	var re *oauth2.RetrieveError
	if errors.As(err, &re) && re.Response != nil {
		return fmt.Errorf("token endpoint: %d %s", re.Response.StatusCode, re.ErrorCode)
	}
	if re != nil {
		return fmt.Errorf("token endpoint: %s", re.ErrorCode)
	}
	return err
}

// googleError keeps Google's own error codes out of the web client, except a
// refusal, which the user should be told about.
func googleError(e string) string {
	if e == errAccessDenied {
		return errAccessDenied
	}
	return errFailed
}

// backToWeb sends the browser to the web client's callback page, with
// ?error=<code> unless the sign-in succeeded.
func (g *Google) backToWeb(w http.ResponseWriter, r *http.Request, code string) {
	target := g.webBaseURL + webCallbackPath
	if code != "" {
		target += "?" + url.Values{"error": {code}}.Encode()
	}
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, target, http.StatusFound)
}
