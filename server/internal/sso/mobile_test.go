package sso

import (
	"crypto/rsa"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const testAndroidClientID = "android-client-id.apps.googleusercontent.com"

func setupMobile(t *testing.T, configured bool) *testEnv {
	t.Helper()
	return setupWith(t, func(cfg *Config) {
		if configured {
			cfg.AndroidClientID = testAndroidClientID
		}
	})
}

// idToken is what Google's token endpoint gives the app; edit may change its claims.
func (f *fakeGoogle) idToken(t *testing.T, edit func(jwt.MapClaims)) string {
	t.Helper()
	return f.idTokenSignedBy(t, f.key, edit)
}

func (f *fakeGoogle) idTokenSignedBy(t *testing.T, key *rsa.PrivateKey, edit func(jwt.MapClaims)) string {
	t.Helper()
	now := time.Now()
	claims := jwt.MapClaims{
		"iss":            f.url,
		"aud":            testAndroidClientID,
		"sub":            "google-sub-1",
		"email":          "user@example.com",
		"email_verified": true,
		"nonce":          "app-nonce",
		"iat":            now.Unix(),
		"exp":            now.Add(time.Hour).Unix(),
	}
	if edit != nil {
		edit(claims)
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	tok.Header["kid"] = testKeyID
	signed, err := tok.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return signed
}

func (e *testEnv) postMobile(t *testing.T, contentType, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/auth/google/mobile", strings.NewReader(body))
	req.Header.Set("Content-Type", contentType)
	rec := httptest.NewRecorder()
	e.mux.ServeHTTP(rec, req)
	return rec
}

func mobileBody(idToken, nonce string) string {
	b, _ := json.Marshal(map[string]string{"id_token": idToken, "nonce": nonce})
	return string(b)
}

// signInNonce asks the server for a nonce, as the app does before opening Google.
func (e *testEnv) signInNonce(t *testing.T) string {
	t.Helper()
	rec := e.get(t, mobilePath)
	var got struct {
		Nonce string `json:"nonce"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); rec.Code != http.StatusOK || err != nil || got.Nonce == "" {
		t.Fatalf("got %d %s, want 200 with a nonce", rec.Code, rec.Body)
	}
	return got.Nonce
}

func withNonce(nonce string, edit func(jwt.MapClaims)) func(jwt.MapClaims) {
	return func(c jwt.MapClaims) {
		c["nonce"] = nonce
		if edit != nil {
			edit(c)
		}
	}
}

func errorCode(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	var body struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("body %q is not an error: %v", rec.Body, err)
	}
	return body.Error
}

func TestMobileConfigGivesTheClientIDAndAFreshNonce(t *testing.T) {
	e := setupMobile(t, true)
	rec := e.get(t, mobilePath)
	var got struct {
		ClientID string `json:"client_id"`
		Nonce    string `json:"nonce"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); rec.Code != http.StatusOK || err != nil || got.ClientID != testAndroidClientID || got.Nonce == "" {
		t.Fatalf("got %d %s, want 200 with the Android client ID and a nonce", rec.Code, rec.Body)
	}
	if again := e.signInNonce(t); again == got.Nonce {
		t.Fatal("two requests got the same nonce")
	}

	rec = setupMobile(t, false).get(t, mobilePath)
	if rec.Code != http.StatusServiceUnavailable || errorCode(t, rec) != errNotConfigured {
		t.Fatalf("not configured: got %d %s, want 503 not_configured", rec.Code, rec.Body)
	}
}

func TestMobileSignInReturnsASession(t *testing.T) {
	e := setupMobile(t, true)
	nonce := e.signInNonce(t)

	rec := e.postMobile(t, "application/json", mobileBody(e.google.idToken(t, withNonce(nonce, nil)), nonce))

	var got struct {
		AccessToken string `json:"access_token"`
		TokenType   string `json:"token_type"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); rec.Code != http.StatusOK || err != nil || got.TokenType != "Bearer" {
		t.Fatalf("got %d %s, want 200 with a Bearer token", rec.Code, rec.Body)
	}
	if _, err := e.tokens.Parse(got.AccessToken); err != nil {
		t.Fatalf("access token does not verify: %v", err)
	}
	if n := e.userCount(t); n != 1 {
		t.Fatalf("%d users, want the new account", n)
	}
}

func TestMobileSignInNonceWorksOnce(t *testing.T) {
	e := setupMobile(t, true)
	nonce := e.signInNonce(t)
	body := mobileBody(e.google.idToken(t, withNonce(nonce, nil)), nonce)
	if rec := e.postMobile(t, "application/json", body); rec.Code != http.StatusOK {
		t.Fatalf("first sign-in: got %d %s, want 200", rec.Code, rec.Body)
	}

	rec := e.postMobile(t, "application/json", body)

	if rec.Code != http.StatusUnauthorized || errorCode(t, rec) != errInvalidIDToken {
		t.Fatalf("replayed token: got %d %s, want 401 %s", rec.Code, rec.Body, errInvalidIDToken)
	}
}

func TestMobileSignInRefusesANonceTheServerNeverIssued(t *testing.T) {
	e := setupMobile(t, true)
	idToken := e.google.idToken(t, withNonce("made-up-nonce", nil))

	rec := e.postMobile(t, "application/json", mobileBody(idToken, "made-up-nonce"))

	if rec.Code != http.StatusUnauthorized || errorCode(t, rec) != errInvalidIDToken {
		t.Fatalf("got %d %s, want 401 %s", rec.Code, rec.Body, errInvalidIDToken)
	}
	if n := e.userCount(t); n != 0 {
		t.Fatalf("%d users, want none", n)
	}
}

func TestMobileSignInRefusesBadIDTokens(t *testing.T) {
	tests := []struct {
		name      string
		edit      func(jwt.MapClaims)
		otherKey  bool
		wantCode  int
		wantError string
	}{
		{"token for another nonce", func(c jwt.MapClaims) { c["nonce"] = "other-nonce" }, false, http.StatusUnauthorized, errInvalidIDToken},
		{"web client audience", func(c jwt.MapClaims) { c["aud"] = testClientID }, false, http.StatusUnauthorized, errInvalidIDToken},
		{"expired", func(c jwt.MapClaims) { c["exp"] = time.Now().Add(-time.Minute).Unix() }, false, http.StatusUnauthorized, errInvalidIDToken},
		{"other issuer", func(c jwt.MapClaims) { c["iss"] = "https://evil.test" }, false, http.StatusUnauthorized, errInvalidIDToken},
		{"other signing key", nil, true, http.StatusUnauthorized, errInvalidIDToken},
		{"not a JWT", nil, false, http.StatusUnauthorized, errInvalidIDToken},
		{"unverified e-mail", func(c jwt.MapClaims) { c["email_verified"] = false }, false, http.StatusConflict, errUnverified},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			e := setupMobile(t, true)
			nonce := e.signInNonce(t)
			idToken := e.google.idToken(t, withNonce(nonce, tt.edit))
			if tt.otherKey {
				idToken = e.google.idTokenSignedBy(t, newKey(t), withNonce(nonce, tt.edit))
			}
			if tt.name == "not a JWT" {
				idToken = "not-a-jwt"
			}

			rec := e.postMobile(t, "application/json", mobileBody(idToken, nonce))

			if rec.Code != tt.wantCode || errorCode(t, rec) != tt.wantError {
				t.Fatalf("got %d %s, want %d %s", rec.Code, rec.Body, tt.wantCode, tt.wantError)
			}
			if n := e.userCount(t); n != 0 {
				t.Fatalf("%d users, want none", n)
			}
		})
	}
}

func TestMobileSignInRejectsBadRequests(t *testing.T) {
	e := setupMobile(t, true)
	idToken := e.google.idToken(t, nil)
	for name, body := range map[string]struct{ contentType, body string }{
		"no nonce":      {"application/json", mobileBody(idToken, "")},
		"no id token":   {"application/json", mobileBody("", "app-nonce")},
		"unknown field": {"application/json", `{"id_token":"x","nonce":"n","extra":1}`},
		"not JSON":      {"application/json", `id_token=x`},
		"text/plain":    {"text/plain", mobileBody(idToken, "app-nonce")},
	} {
		t.Run(name, func(t *testing.T) {
			if rec := e.postMobile(t, body.contentType, body.body); rec.Code != http.StatusBadRequest || errorCode(t, rec) != "invalid_body" {
				t.Fatalf("got %d %s, want 400 invalid_body", rec.Code, rec.Body)
			}
		})
	}
	if n := e.userCount(t); n != 0 {
		t.Fatalf("%d users, want none", n)
	}
}

func TestMobileSignInNotConfigured(t *testing.T) {
	e := setupMobile(t, false)
	rec := e.postMobile(t, "application/json", mobileBody(e.google.idToken(t, nil), "app-nonce"))
	if rec.Code != http.StatusServiceUnavailable || errorCode(t, rec) != errNotConfigured {
		t.Fatalf("got %d %s, want 503 not_configured", rec.Code, rec.Body)
	}
}
