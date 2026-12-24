// Package sso signs users in with Google OIDC. GitHub has OAuth2 but no OIDC,
// so package oauth only links it as a service.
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
	webCallbackPath = "/auth/google/callback"
)

// Error codes sent to the web client as ?error= and to the Android app as {"error": ...}.
const (
	errAccessDenied   = "access_denied"
	errUnverified     = "unverified_email"
	errBadState       = "invalid_state"
	errNotConfigured  = "not_configured"
	errFailed         = "oidc_failed"
	errInvalidIDToken = "invalid_id_token"
)

type Endpoints struct {
	Issuer, AuthURL, TokenURL, JWKSURL string
}

// Fixed rather than discovered, so the API starts without reaching Google.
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
	APIBaseURL      string
	WebBaseURL      string
	AndroidClientID string
	Endpoints       Endpoints
}

type Sessions interface {
	SignInWithGoogle(ctx context.Context, id auth.GoogleIdentity) (string, time.Duration, error)
	SetSession(w http.ResponseWriter, token string, ttl time.Duration)
	WriteToken(w http.ResponseWriter, token string, ttl time.Duration)
}

type Google struct {
	oauth           *oauth2.Config // nil when GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is unset
	verifier        *oidc.IDTokenVerifier
	androidClientID string
	androidVerifier *oidc.IDTokenVerifier // nil when GOOGLE_ANDROID_CLIENT_ID is unset
	states          *redis.Client
	sessions        Sessions
	webBaseURL      string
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
	e := cfg.Endpoints
	provider := (&oidc.ProviderConfig{IssuerURL: e.Issuer, AuthURL: e.AuthURL, TokenURL: e.TokenURL, JWKSURL: e.JWKSURL}).
		NewProvider(oidc.ClientContext(context.Background(), g.client))
	if cfg.AndroidClientID != "" {
		g.androidClientID = cfg.AndroidClientID
		g.androidVerifier = provider.Verifier(&oidc.Config{ClientID: cfg.AndroidClientID})
	}
	if cfg.ClientID == "" || cfg.ClientSecret == "" {
		return g
	}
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
	mux.HandleFunc("GET "+mobilePath, g.handleMobileConfig)
	mux.HandleFunc("POST "+mobilePath, g.handleMobileSignIn)
}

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

// The state and binding cookie must prove this browser started the sign-in
// before the ID token is checked and any account is touched.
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
	return verifiedIdentity(ctx, g.verifier, raw, p.Nonce)
}

// Verify checks signature, issuer, audience and expiry; the nonce is ours to check.
func verifiedIdentity(ctx context.Context, verifier *oidc.IDTokenVerifier, raw, nonce string) (auth.GoogleIdentity, error) {
	idToken, err := verifier.Verify(ctx, raw)
	if err != nil {
		return auth.GoogleIdentity{}, fmt.Errorf("id token: %w", err)
	}
	if subtle.ConstantTimeCompare([]byte(idToken.Nonce), []byte(nonce)) != 1 {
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

// The token endpoint's response body stays out of the logs.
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

// Only a refusal is passed on; other Google codes stay out of the web client.
func googleError(e string) string {
	if e == errAccessDenied {
		return errAccessDenied
	}
	return errFailed
}

func (g *Google) backToWeb(w http.ResponseWriter, r *http.Request, code string) {
	target := g.webBaseURL + webCallbackPath
	if code != "" {
		target += "?" + url.Values{"error": {code}}.Encode()
	}
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, target, http.StatusFound)
}
