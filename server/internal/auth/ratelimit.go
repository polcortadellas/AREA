package auth

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log/slog"
	"math"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/polcortadellas/AREA/server/internal/httpjson"
)

// Limiter is implemented by ratelimit.Redis.
type Limiter interface {
	Hit(ctx context.Context, key string, limit int, window time.Duration) (bool, time.Duration, error)
}

type Limit struct {
	Max    int
	Window time.Duration
}

func (l Limit) String() string { return fmt.Sprintf("%d/%s", l.Max, l.Window) }

type Limits struct {
	LoginPerIP         Limit
	LoginPerAccount    Limit
	RegisterPerIP      Limit
	RegisterPerAccount Limit
}

var DefaultLimits = Limits{
	LoginPerIP:         Limit{30, 15 * time.Minute},
	LoginPerAccount:    Limit{10, 15 * time.Minute},
	RegisterPerIP:      Limit{10, time.Hour},
	RegisterPerAccount: Limit{3, time.Hour},
}

// LimitsFromEnv reads AUTH_LIMIT_* as "<attempts>/<window>", e.g. "10/15m".
func LimitsFromEnv(getenv func(string) string) (Limits, error) {
	l := DefaultLimits
	for name, dst := range map[string]*Limit{
		"AUTH_LIMIT_LOGIN_IP":         &l.LoginPerIP,
		"AUTH_LIMIT_LOGIN_ACCOUNT":    &l.LoginPerAccount,
		"AUTH_LIMIT_REGISTER_IP":      &l.RegisterPerIP,
		"AUTH_LIMIT_REGISTER_ACCOUNT": &l.RegisterPerAccount,
	} {
		v := getenv(name)
		if v == "" {
			continue
		}
		n, w, ok := strings.Cut(v, "/")
		attempts, err := strconv.Atoi(n)
		window, werr := time.ParseDuration(w)
		if !ok || err != nil || werr != nil || attempts < 1 || window <= 0 {
			return Limits{}, fmt.Errorf("%s must look like 10/15m, got %q", name, v)
		}
		*dst = Limit{attempts, window}
	}
	return l, nil
}

// SetRateLimit turns the limits on. Without it nothing is limited, as in tests.
func (s *Service) SetRateLimit(limiter Limiter, limits Limits) {
	s.limiter, s.limits = limiter, limits
}

type check struct {
	name  string
	key   string
	limit Limit
}

// allowed counts the attempt against every check and answers 429 when one is
// exceeded. If Redis is down the attempt goes through: a login outage would
// hurt every user, a missing limit only helps an attacker for that time.
func (s *Service) allowed(w http.ResponseWriter, r *http.Request, action string, checks ...check) bool {
	if s.limiter == nil {
		return true
	}
	ip := clientIP(r)
	var wait time.Duration
	refused := ""
	for _, c := range checks {
		ok, retry, err := s.limiter.Hit(r.Context(), action+":"+c.key, c.limit.Max, c.limit.Window)
		if err != nil {
			slog.Warn("auth: rate limit unavailable, attempt allowed", "action", action, "err", err)
			return true
		}
		if !ok && retry > wait {
			wait, refused = retry, c.name
		}
	}
	if refused == "" {
		return true
	}
	seconds := int(math.Ceil(wait.Seconds()))
	slog.Warn("auth: rate limited", "action", action, "limit", refused, "ip", ip, "retry_after_s", seconds)
	w.Header().Set("Retry-After", strconv.Itoa(seconds))
	httpjson.Error(w, http.StatusTooManyRequests, "too_many_attempts")
	return false
}

func ipCheck(r *http.Request, l Limit) check {
	return check{name: "ip", key: "ip:" + clientIP(r), limit: l}
}

// The address is hashed so Redis never holds e-mail addresses.
func accountCheck(email string, l Limit) check {
	sum := sha256.Sum256([]byte(strings.ToLower(strings.TrimSpace(email))))
	return check{name: "account", key: "account:" + hex.EncodeToString(sum[:16]), limit: l}
}

// The api is reached directly, without a proxy in front, so RemoteAddr is the client.
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
