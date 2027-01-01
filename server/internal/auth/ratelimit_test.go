package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"
)

// fakeLimiter counts like ratelimit.Redis, but its windows only end on reset.
type fakeLimiter struct {
	counts map[string]int
	err    error
	hang   bool // answers only when the caller gives up
}

func (f *fakeLimiter) Hit(ctx context.Context, key string, limit int, window time.Duration) (bool, time.Duration, error) {
	if f.hang {
		select {
		case <-ctx.Done():
			return true, 0, ctx.Err()
		case <-time.After(10 * time.Second):
			return true, 0, errors.New("nobody gave up")
		}
	}
	if f.err != nil {
		return true, 0, f.err
	}
	f.counts[key]++
	if f.counts[key] > limit {
		return false, window, nil
	}
	return true, 0, nil
}

func (f *fakeLimiter) reset() { f.counts = map[string]int{} }

// newLimitedServer is newTestServer with the limits turned on.
func newLimitedServer(t *testing.T, limits Limits) (*testServer, *fakeLimiter) {
	t.Helper()
	s := newTestServer(t)
	limiter := &fakeLimiter{counts: map[string]int{}}
	s.svc.SetRateLimit(limiter, limits)
	return s, limiter
}

func (s *testServer) post(path, ip string, body any) *httptest.ResponseRecorder {
	s.t.Helper()
	data, _ := json.Marshal(body)
	req := httptest.NewRequestWithContext(s.t.Context(), http.MethodPost, path, bytes.NewReader(data))
	req.Header.Set("Content-Type", "application/json")
	req.RemoteAddr = ip + ":40000"
	return s.send(req)
}

func errorCode(rec *httptest.ResponseRecorder) string {
	var body struct {
		Error string `json:"error"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	return body.Error
}

var wide = Limit{1000, time.Hour}

func registeredUser(t *testing.T, s *testServer, email, password string) {
	t.Helper()
	s.do("POST", "/auth/register", "", map[string]string{"email": email, "password": password})
	s.do("POST", "/auth/verify-email", "", map[string]string{"token": s.mail.lastToken(t)})
}

func TestLoginIsLimitedPerAccount(t *testing.T) {
	s, limiter := newLimitedServer(t, Limits{LoginPerIP: wide, LoginPerAccount: Limit{3, 15 * time.Minute}, RegisterPerIP: wide, RegisterPerAccount: wide})
	registeredUser(t, s, "bob@example.com", "right-password")

	for i := 1; i <= 3; i++ {
		if rec := s.post("/auth/login", "198.51.100.7", map[string]string{"email": "bob@example.com", "password": "guess"}); rec.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d: %d, want 401", i, rec.Code)
		}
	}
	// Even the right password is refused until the window ends, and from another address too.
	rec := s.post("/auth/login", "203.0.113.9", map[string]string{"email": "BOB@example.com", "password": "right-password"})
	if rec.Code != http.StatusTooManyRequests || errorCode(rec) != "too_many_attempts" {
		t.Fatalf("over the limit: %d %s, want 429 too_many_attempts", rec.Code, rec.Body)
	}
	if got := rec.Header().Get("Retry-After"); got != "900" {
		t.Errorf("Retry-After = %q, want 900", got)
	}

	limiter.reset() // the window ended
	if rec := s.post("/auth/login", "198.51.100.7", map[string]string{"email": "bob@example.com", "password": "right-password"}); rec.Code != http.StatusOK {
		t.Errorf("after the window: %d, want 200: the user is never locked out for good", rec.Code)
	}
}

// Every spelling the login accepts for one account shares its counter.
func TestAccountLimitCoversEverySpelling(t *testing.T) {
	s, _ := newLimitedServer(t, Limits{LoginPerIP: wide, LoginPerAccount: Limit{1, time.Minute}, RegisterPerIP: wide, RegisterPerAccount: Limit{1, time.Minute}})
	registeredUser(t, s, "bob@example.com", "right-password")
	s.post("/auth/login", "198.51.100.7", map[string]string{"email": "bob@example.com", "password": "guess"})

	for _, email := range []string{"<bob@example.com>", "<  bob@example.com>", `"bob"@example.com`, "<BOB@example.com> ()"} {
		for _, path := range []string{"/auth/login", "/auth/register"} {
			if rec := s.post(path, "198.51.100.7", map[string]string{"email": email, "password": "right-password"}); rec.Code != http.StatusTooManyRequests {
				t.Errorf("%s as %q: %d, want 429", path, email, rec.Code)
			}
		}
	}
}

func TestClientIP(t *testing.T) {
	s := &Service{limits: Limits{TrustedProxies: []netip.Prefix{netip.MustParsePrefix("172.19.0.0/16")}}}
	for _, c := range []struct{ name, remote, forwarded, want string }{
		{"no proxy", "198.51.100.7:4000", "", "198.51.100.7"},
		{"header from an untrusted client", "198.51.100.7:4000", "203.0.113.9", "198.51.100.7"},
		{"behind the proxy", "172.19.0.5:4000", "203.0.113.9", "203.0.113.9"},
		{"address invented by the client", "172.19.0.5:4000", "10.0.0.1, 203.0.113.9", "203.0.113.9"},
		{"two proxies", "172.19.0.5:4000", "203.0.113.9, 172.19.0.6", "203.0.113.9"},
		{"proxy without the header", "172.19.0.5:4000", "", "172.19.0.5"},
		{"broken header", "172.19.0.5:4000", "nonsense", "172.19.0.5"},
	} {
		r := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/auth/login", nil)
		r.RemoteAddr = c.remote
		if c.forwarded != "" {
			r.Header.Set("X-Forwarded-For", c.forwarded)
		}
		if got := s.clientIP(r); got != c.want {
			t.Errorf("%s: %s, want %s", c.name, got, c.want)
		}
	}
}

func TestLoginIsLimitedPerAddress(t *testing.T) {
	s, _ := newLimitedServer(t, Limits{LoginPerIP: Limit{2, time.Minute}, LoginPerAccount: wide, RegisterPerIP: wide, RegisterPerAccount: wide})

	for _, email := range []string{"a@example.com", "b@example.com"} {
		if rec := s.post("/auth/login", "198.51.100.7", map[string]string{"email": email, "password": "x"}); rec.Code != http.StatusUnauthorized {
			t.Fatalf("%s: %d, want 401", email, rec.Code)
		}
	}
	if rec := s.post("/auth/login", "198.51.100.7", map[string]string{"email": "c@example.com", "password": "x"}); rec.Code != http.StatusTooManyRequests {
		t.Errorf("third account from the same address: %d, want 429", rec.Code)
	}
	if rec := s.post("/auth/login", "203.0.113.9", map[string]string{"email": "c@example.com", "password": "x"}); rec.Code != http.StatusUnauthorized {
		t.Errorf("another address: %d, want 401", rec.Code)
	}
}

// Or one address could block the login of any number of accounts.
func TestBlockedAddressDoesNotUseUpAccounts(t *testing.T) {
	s, _ := newLimitedServer(t, Limits{LoginPerIP: Limit{1, time.Minute}, LoginPerAccount: Limit{2, time.Minute}, RegisterPerIP: wide, RegisterPerAccount: wide})
	registeredUser(t, s, "bob@example.com", "right-password")

	s.post("/auth/login", "198.51.100.7", map[string]string{"email": "a@example.com", "password": "x"})
	for i := 0; i < 3; i++ {
		if rec := s.post("/auth/login", "198.51.100.7", map[string]string{"email": "bob@example.com", "password": "x"}); rec.Code != http.StatusTooManyRequests {
			t.Fatalf("blocked address: %d, want 429", rec.Code)
		}
	}
	if rec := s.post("/auth/login", "203.0.113.9", map[string]string{"email": "bob@example.com", "password": "right-password"}); rec.Code != http.StatusOK {
		t.Errorf("the user from another address: %d, want 200", rec.Code)
	}
}

// Registering an address again e-mails its owner, so the limit also stops mail flooding.
func TestRegisterIsLimitedPerAccount(t *testing.T) {
	s, _ := newLimitedServer(t, Limits{LoginPerIP: wide, LoginPerAccount: wide, RegisterPerIP: wide, RegisterPerAccount: Limit{1, time.Hour}})
	body := map[string]string{"email": "carol@example.com", "password": "s3cret-password"}

	if rec := s.post("/auth/register", "198.51.100.7", body); rec.Code != http.StatusAccepted {
		t.Fatalf("first: %d, want 202", rec.Code)
	}
	rec := s.post("/auth/register", "198.51.100.8", body)
	if rec.Code != http.StatusTooManyRequests || rec.Header().Get("Retry-After") != "3600" {
		t.Errorf("second: %d Retry-After %q, want 429 and 3600", rec.Code, rec.Header().Get("Retry-After"))
	}
	if n := len(s.mail.sent); n != 1 {
		t.Errorf("%d e-mails sent, want 1", n)
	}
}

func TestRegisterIsLimitedPerAddress(t *testing.T) {
	s, _ := newLimitedServer(t, Limits{LoginPerIP: wide, LoginPerAccount: wide, RegisterPerIP: Limit{1, time.Hour}, RegisterPerAccount: wide})

	s.post("/auth/register", "198.51.100.7", map[string]string{"email": "d@example.com", "password": "s3cret-password"})
	if rec := s.post("/auth/register", "198.51.100.7", map[string]string{"email": "e@example.com", "password": "s3cret-password"}); rec.Code != http.StatusTooManyRequests {
		t.Errorf("second account from the same address: %d, want 429", rec.Code)
	}
}

func TestLoginStillWorksWhenTheLimiterIsDown(t *testing.T) {
	s, limiter := newLimitedServer(t, Limits{LoginPerIP: Limit{1, time.Minute}, LoginPerAccount: Limit{1, time.Minute}, RegisterPerIP: wide, RegisterPerAccount: wide})
	registeredUser(t, s, "dave@example.com", "right-password")
	limiter.err = errors.New("redis down")

	for i := 0; i < 3; i++ {
		if rec := s.post("/auth/login", "198.51.100.7", map[string]string{"email": "dave@example.com", "password": "right-password"}); rec.Code != http.StatusOK {
			t.Fatalf("attempt %d: %d, want 200", i, rec.Code)
		}
	}
}

func TestLoginDoesNotWaitForAHungLimiter(t *testing.T) {
	s, limiter := newLimitedServer(t, Limits{LoginPerIP: wide, LoginPerAccount: wide, RegisterPerIP: wide, RegisterPerAccount: wide})
	registeredUser(t, s, "frank@example.com", "right-password")
	limiter.hang = true

	start := time.Now()
	rec := s.post("/auth/login", "198.51.100.7", map[string]string{"email": "frank@example.com", "password": "right-password"})
	if took := time.Since(start); rec.Code != http.StatusOK || took > 5*time.Second {
		t.Errorf("%d after %v, want 200 in about %v", rec.Code, took, limiterTimeout)
	}
}

// Limited and failed attempts are logged with the address, never the e-mail or the password.
func TestAttemptsAreLoggedWithoutSecrets(t *testing.T) {
	var logs bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(prev) })

	s, _ := newLimitedServer(t, Limits{LoginPerIP: wide, LoginPerAccount: Limit{1, time.Minute}, RegisterPerIP: wide, RegisterPerAccount: wide})
	for i := 0; i < 2; i++ {
		s.post("/auth/login", "198.51.100.7", map[string]string{"email": "eve@example.com", "password": "hunter2-secret"})
	}

	out := logs.String()
	for _, want := range []string{"auth: login failed", "auth: rate limited", "ip=198.51.100.7", "limit=account", "retry_after_s=60"} {
		if !strings.Contains(out, want) {
			t.Errorf("logs lack %q:\n%s", want, out)
		}
	}
	for _, secret := range []string{"hunter2-secret", "eve@example.com"} {
		if strings.Contains(out, secret) {
			t.Errorf("logs contain %q:\n%s", secret, out)
		}
	}
}

func TestLimitsFromEnv(t *testing.T) {
	env := map[string]string{"AUTH_LIMIT_LOGIN_ACCOUNT": "5/10m", "AUTH_LIMIT_REGISTER_IP": "2/30s", "TRUSTED_PROXIES": "172.19.0.0/16, 127.0.0.1/32"}
	l, err := LimitsFromEnv(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	if l.LoginPerAccount != (Limit{5, 10 * time.Minute}) || l.RegisterPerIP != (Limit{2, 30 * time.Second}) {
		t.Errorf("limits = %+v", l)
	}
	if len(l.TrustedProxies) != 2 || l.TrustedProxies[1].String() != "127.0.0.1/32" {
		t.Errorf("trusted proxies = %v", l.TrustedProxies)
	}
	if l.LoginPerIP != DefaultLimits.LoginPerIP || l.RegisterPerAccount != DefaultLimits.RegisterPerAccount {
		t.Errorf("unset limits should keep their defaults: %+v", l)
	}

	for _, bad := range []string{"5", "x/10m", "5/x", "0/10m", "5/-1m"} {
		if _, err := LimitsFromEnv(func(k string) string {
			if k == "AUTH_LIMIT_LOGIN_IP" {
				return bad
			}
			return ""
		}); err == nil {
			t.Errorf("%q accepted", bad)
		}
	}
	if _, err := LimitsFromEnv(func(k string) string { return map[string]string{"TRUSTED_PROXIES": "proxy"}[k] }); err == nil {
		t.Error("TRUSTED_PROXIES=proxy accepted")
	}
}
