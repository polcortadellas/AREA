package sso

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/polcortadellas/AREA/server/internal/auth"
	"github.com/polcortadellas/AREA/server/internal/db/dbtest"
)

const (
	testClientID = "client-id.apps.googleusercontent.com"
	testKeyID    = "test-key"
	webCallback  = "http://web.test/auth/google/callback"
)

// fakeGoogle is Google's token and key endpoints: it checks PKCE and returns
// an ID token signed with its own RSA key.
type fakeGoogle struct {
	url string
	key *rsa.PrivateKey

	mu     sync.Mutex
	grants map[string]grant // authorization code -> what it returns
}

type grant struct {
	challenge string
	claims    jwt.MapClaims
	signer    *rsa.PrivateKey
}

func newFakeGoogle(t *testing.T) *fakeGoogle {
	t.Helper()
	f := &fakeGoogle{key: newKey(t), grants: map[string]grant{}}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /token", f.token)
	mux.HandleFunc("GET /certs", f.certs)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	f.url = srv.URL
	return f
}

func newKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func (f *fakeGoogle) endpoints() Endpoints {
	return Endpoints{Issuer: f.url, AuthURL: f.url + "/auth", TokenURL: f.url + "/token", JWKSURL: f.url + "/certs"}
}

// allow makes code valid for the consent URL the user was sent to, returning
// an ID token whose claims edit may change.
func (f *fakeGoogle) allow(code string, consent *url.URL, edit func(jwt.MapClaims)) {
	now := time.Now()
	claims := jwt.MapClaims{
		"iss":            f.url,
		"aud":            testClientID,
		"sub":            "google-sub-1",
		"email":          "user@example.com",
		"email_verified": true,
		"nonce":          consent.Query().Get("nonce"),
		"iat":            now.Unix(),
		"exp":            now.Add(time.Hour).Unix(),
	}
	if edit != nil {
		edit(claims)
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.grants[code] = grant{challenge: consent.Query().Get("code_challenge"), claims: claims, signer: f.key}
}

func (f *fakeGoogle) signWith(code string, key *rsa.PrivateKey) {
	f.mu.Lock()
	defer f.mu.Unlock()
	g := f.grants[code]
	g.signer = key
	f.grants[code] = g
}

func (f *fakeGoogle) token(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil || r.PostForm.Get("grant_type") != "authorization_code" {
		oauthError(w, "invalid_request")
		return
	}
	f.mu.Lock()
	g, ok := f.grants[r.PostForm.Get("code")]
	delete(f.grants, r.PostForm.Get("code"))
	f.mu.Unlock()

	sum := sha256.Sum256([]byte(r.PostForm.Get("code_verifier")))
	if !ok || base64.RawURLEncoding.EncodeToString(sum[:]) != g.challenge {
		oauthError(w, "invalid_grant")
		return
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, g.claims)
	tok.Header["kid"] = testKeyID
	idToken, err := tok.SignedString(g.signer)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"access_token": "google-access-token",
		"token_type":   "Bearer",
		"expires_in":   3600,
		"id_token":     idToken,
	})
}

func (f *fakeGoogle) certs(w http.ResponseWriter, _ *http.Request) {
	pub := f.key.PublicKey
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
		"kty": "RSA", "alg": "RS256", "use": "sig", "kid": testKeyID,
		"n": base64.RawURLEncoding.EncodeToString(pub.N.Bytes()),
		"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(pub.E)).Bytes()),
	}}})
}

func oauthError(w http.ResponseWriter, code string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusBadRequest)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": code})
}

type testEnv struct {
	mux    *http.ServeMux
	pool   *pgxpool.Pool
	tokens *auth.Tokens
	google *fakeGoogle
}

func testRedis(t *testing.T) *redis.Client {
	t.Helper()
	addr := os.Getenv("REDIS_URL")
	if addr == "" {
		t.Skip("REDIS_URL not set (use a throwaway Redis)")
	}
	opt, err := redis.ParseURL(addr)
	if err != nil {
		t.Fatal(err)
	}
	c := redis.NewClient(opt)
	t.Cleanup(func() { _ = c.Close() })
	return c
}

func setup(t *testing.T, configured bool) *testEnv {
	t.Helper()
	pool := dbtest.Pool(t)
	tokens, err := auth.NewTokens(strings.Repeat("k", auth.MinSecretLen), time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	sessions, err := auth.NewService(pool, tokens, nil, "http://web.test")
	if err != nil {
		t.Fatal(err)
	}
	google := newFakeGoogle(t)
	cfg := Config{APIBaseURL: "http://api.test", WebBaseURL: "http://web.test", Endpoints: google.endpoints()}
	if configured {
		cfg.ClientID, cfg.ClientSecret = testClientID, "client-secret"
	}
	mux := http.NewServeMux()
	NewGoogle(cfg, testRedis(t), sessions).Routes(mux)
	return &testEnv{mux: mux, pool: pool, tokens: tokens, google: google}
}

func (e *testEnv) get(t *testing.T, target string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, target, nil)
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	e.mux.ServeHTTP(rec, req)
	return rec
}

// start begins a sign-in and returns Google's consent URL and the binding cookie.
func (e *testEnv) start(t *testing.T) (*url.URL, *http.Cookie) {
	t.Helper()
	rec := e.get(t, "/auth/google/start")
	consent := location(t, rec)
	binding := findCookie(rec.Result().Cookies(), bindingCookie)
	if binding == nil {
		t.Fatal("no binding cookie")
	}
	return consent, binding
}

func (e *testEnv) callback(t *testing.T, q url.Values, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	return e.get(t, "/auth/google/callback?"+q.Encode(), cookies...)
}

func (e *testEnv) userCount(t *testing.T) int {
	t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), "SELECT count(*) FROM users").Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func location(t *testing.T, rec *httptest.ResponseRecorder) *url.URL {
	t.Helper()
	if rec.Code != http.StatusFound {
		t.Fatalf("status %d, want 302; body %s", rec.Code, rec.Body)
	}
	u, err := url.Parse(rec.Header().Get("Location"))
	if err != nil {
		t.Fatal(err)
	}
	return u
}

// backToWeb checks the redirect to the web client's callback page and
// returns its error code, empty on success.
func backToWeb(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	u := location(t, rec)
	if got := u.Scheme + "://" + u.Host + u.Path; got != webCallback {
		t.Fatalf("redirected to %s, want %s", got, webCallback)
	}
	return u.Query().Get("error")
}

func findCookie(cookies []*http.Cookie, name string) *http.Cookie {
	for _, c := range cookies {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func TestStartRedirectsToGoogleWithPKCEAndNonce(t *testing.T) {
	e := setup(t, true)

	rec := e.get(t, "/auth/google/start")

	consent := location(t, rec)
	if got := consent.Scheme + "://" + consent.Host + consent.Path; got != e.google.url+"/auth" {
		t.Errorf("redirected to %s", got)
	}
	q := consent.Query()
	want := map[string]string{
		"client_id":             testClientID,
		"redirect_uri":          "http://api.test/auth/google/callback",
		"response_type":         "code",
		"scope":                 "openid email",
		"code_challenge_method": "S256",
	}
	for k, v := range want {
		if q.Get(k) != v {
			t.Errorf("%s = %q, want %q", k, q.Get(k), v)
		}
	}
	for _, k := range []string{"state", "nonce", "code_challenge"} {
		if len(q.Get(k)) < 32 {
			t.Errorf("%s = %q, want a random value", k, q.Get(k))
		}
	}
	if q.Get("state") == q.Get("nonce") {
		t.Error("state and nonce are the same value")
	}
	if rec.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("Cache-Control = %q", rec.Header().Get("Cache-Control"))
	}
	c := findCookie(rec.Result().Cookies(), bindingCookie)
	if c == nil || !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.Path != "/auth/google/callback" || c.MaxAge <= 0 {
		t.Errorf("binding cookie = %+v", c)
	}
}

func TestCallbackSignsInAndSetsSession(t *testing.T) {
	e := setup(t, true)
	consent, binding := e.start(t)
	e.google.allow("good-code", consent, nil)

	rec := e.callback(t, url.Values{"state": {consent.Query().Get("state")}, "code": {"good-code"}}, binding)

	if code := backToWeb(t, rec); code != "" {
		t.Fatalf("error = %q", code)
	}
	session := findCookie(rec.Result().Cookies(), auth.SessionCookie)
	if session == nil || !session.HttpOnly || session.SameSite != http.SameSiteStrictMode {
		t.Fatalf("session cookie = %+v", session)
	}
	userID, err := e.tokens.Parse(session.Value)
	if err != nil {
		t.Fatalf("session token: %v", err)
	}
	var email string
	var verified bool
	err = e.pool.QueryRow(context.Background(),
		"SELECT email, email_verified_at IS NOT NULL FROM users WHERE id = $1 AND google_sub = 'google-sub-1'", userID,
	).Scan(&email, &verified)
	if err != nil || email != "user@example.com" || !verified {
		t.Errorf("account: email=%q verified=%v err=%v", email, verified, err)
	}
	if c := findCookie(rec.Result().Cookies(), bindingCookie); c == nil || c.MaxAge >= 0 {
		t.Errorf("binding cookie not cleared: %+v", c)
	}
}

func TestCallbackStateWorksOnce(t *testing.T) {
	e := setup(t, true)
	consent, binding := e.start(t)
	e.google.allow("good-code", consent, nil)
	q := url.Values{"state": {consent.Query().Get("state")}, "code": {"good-code"}}
	if code := backToWeb(t, e.callback(t, q, binding)); code != "" {
		t.Fatalf("first callback: error = %q", code)
	}

	rec := e.callback(t, q, binding)

	if code := backToWeb(t, rec); code != "invalid_state" {
		t.Errorf("replayed callback: error = %q, want invalid_state", code)
	}
	if findCookie(rec.Result().Cookies(), auth.SessionCookie) != nil {
		t.Error("replayed callback set a session")
	}
}

func TestCallbackRefusesBadIDTokens(t *testing.T) {
	cases := map[string]struct {
		edit    func(jwt.MapClaims)
		badKey  bool
		wantErr string
	}{
		"unverified e-mail": {edit: func(c jwt.MapClaims) { c["email_verified"] = false }, wantErr: "unverified_email"},
		"bad signature":     {badKey: true, wantErr: "oidc_failed"},
		"expired": {edit: func(c jwt.MapClaims) {
			c["iat"], c["exp"] = time.Now().Add(-2*time.Hour).Unix(), time.Now().Add(-time.Hour).Unix()
		}, wantErr: "oidc_failed"},
		"other nonce":    {edit: func(c jwt.MapClaims) { c["nonce"] = "replayed-nonce" }, wantErr: "oidc_failed"},
		"no nonce":       {edit: func(c jwt.MapClaims) { delete(c, "nonce") }, wantErr: "oidc_failed"},
		"other audience": {edit: func(c jwt.MapClaims) { c["aud"] = "another-client" }, wantErr: "oidc_failed"},
		"other issuer":   {edit: func(c jwt.MapClaims) { c["iss"] = "https://issuer.test" }, wantErr: "oidc_failed"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := setup(t, true)
			consent, binding := e.start(t)
			e.google.allow("good-code", consent, tc.edit)
			if tc.badKey {
				e.google.signWith("good-code", newKey(t))
			}

			rec := e.callback(t, url.Values{"state": {consent.Query().Get("state")}, "code": {"good-code"}}, binding)

			if code := backToWeb(t, rec); code != tc.wantErr {
				t.Errorf("error = %q, want %q", code, tc.wantErr)
			}
			if findCookie(rec.Result().Cookies(), auth.SessionCookie) != nil {
				t.Error("session cookie set")
			}
			if n := e.userCount(t); n != 0 {
				t.Errorf("%d accounts created", n)
			}
		})
	}
}

func TestCallbackRefusesBadState(t *testing.T) {
	cases := map[string]func(state string, binding, other *http.Cookie) (string, []*http.Cookie){
		"unknown state": func(_ string, binding, _ *http.Cookie) (string, []*http.Cookie) {
			return "made-up", []*http.Cookie{binding}
		},
		"no state": func(_ string, binding, _ *http.Cookie) (string, []*http.Cookie) {
			return "", []*http.Cookie{binding}
		},
		"no binding cookie": func(state string, _, _ *http.Cookie) (string, []*http.Cookie) {
			return state, nil
		},
		"other browser's binding cookie": func(state string, _, other *http.Cookie) (string, []*http.Cookie) {
			return state, []*http.Cookie{other}
		},
	}
	for name, build := range cases {
		t.Run(name, func(t *testing.T) {
			e := setup(t, true)
			consent, binding := e.start(t)
			e.google.allow("good-code", consent, nil)
			_, other := e.start(t)
			state, cookies := build(consent.Query().Get("state"), binding, other)

			rec := e.callback(t, url.Values{"state": {state}, "code": {"good-code"}}, cookies...)

			if code := backToWeb(t, rec); code != "invalid_state" {
				t.Errorf("error = %q, want invalid_state", code)
			}
			if findCookie(rec.Result().Cookies(), auth.SessionCookie) != nil {
				t.Error("session cookie set")
			}
			if n := e.userCount(t); n != 0 {
				t.Errorf("%d accounts created", n)
			}
		})
	}
}

func TestCallbackReportsGoogleErrors(t *testing.T) {
	cases := map[string]struct {
		q       url.Values
		wantErr string
	}{
		"user refused":       {url.Values{"error": {"access_denied"}}, "access_denied"},
		"google failed":      {url.Values{"error": {"server_error"}}, "oidc_failed"},
		"no code":            {url.Values{}, "oidc_failed"},
		"code not exchanged": {url.Values{"code": {"unknown-code"}}, "oidc_failed"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := setup(t, true)
			consent, binding := e.start(t)
			tc.q.Set("state", consent.Query().Get("state"))

			rec := e.callback(t, tc.q, binding)

			if code := backToWeb(t, rec); code != tc.wantErr {
				t.Errorf("error = %q, want %q", code, tc.wantErr)
			}
		})
	}
}

func TestNotConfigured(t *testing.T) {
	e := setup(t, false)
	for _, target := range []string{"/auth/google/start", "/auth/google/callback?state=x&code=y"} {
		if code := backToWeb(t, e.get(t, target)); code != "not_configured" {
			t.Errorf("%s: error = %q, want not_configured", target, code)
		}
	}
}
