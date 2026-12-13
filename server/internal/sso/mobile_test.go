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

func TestMobileConfigGivesTheAndroidClientID(t *testing.T) {
	rec := setupMobile(t, true).get(t, "/auth/google/mobile")
	var got struct {
		ClientID string `json:"client_id"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); rec.Code != http.StatusOK || err != nil || got.ClientID != testAndroidClientID {
		t.Fatalf("got %d %s, want 200 with the Android client ID", rec.Code, rec.Body)
	}

	rec = setupMobile(t, false).get(t, "/auth/google/mobile")
	if rec.Code != http.StatusServiceUnavailable || errorCode(t, rec) != errNotConfigured {
		t.Fatalf("not configured: got %d %s, want 503 not_configured", rec.Code, rec.Body)
	}
}

func TestMobileSignInReturnsASession(t *testing.T) {
	e := setupMobile(t, true)

	rec := e.postMobile(t, "application/json", mobileBody(e.google.idToken(t, nil), "app-nonce"))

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

func TestMobileSignInRefusesBadIDTokens(t *testing.T) {
	tests := []struct {
		name      string
		nonce     string
		edit      func(jwt.MapClaims)
		otherKey  bool
		wantCode  int
		wantError string
	}{
		{"other nonce", "other-nonce", nil, false, http.StatusUnauthorized, errInvalidIDToken},
		{"web client audience", "app-nonce", func(c jwt.MapClaims) { c["aud"] = testClientID }, false, http.StatusUnauthorized, errInvalidIDToken},
		{"expired", "app-nonce", func(c jwt.MapClaims) { c["exp"] = time.Now().Add(-time.Minute).Unix() }, false, http.StatusUnauthorized, errInvalidIDToken},
		{"other issuer", "app-nonce", func(c jwt.MapClaims) { c["iss"] = "https://evil.test" }, false, http.StatusUnauthorized, errInvalidIDToken},
		{"other signing key", "app-nonce", nil, true, http.StatusUnauthorized, errInvalidIDToken},
		{"not a JWT", "app-nonce", nil, false, http.StatusUnauthorized, errInvalidIDToken},
		{"unverified e-mail", "app-nonce", func(c jwt.MapClaims) { c["email_verified"] = false }, false, http.StatusConflict, errUnverified},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			e := setupMobile(t, true)
			idToken := e.google.idToken(t, tt.edit)
			if tt.otherKey {
				idToken = e.google.idTokenSignedBy(t, newKey(t), tt.edit)
			}
			if tt.name == "not a JWT" {
				idToken = "not-a-jwt"
			}

			rec := e.postMobile(t, "application/json", mobileBody(idToken, tt.nonce))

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
