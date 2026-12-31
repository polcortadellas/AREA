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
	"net/netip"
	"slices"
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
	// Only these may name the client in X-Forwarded-For, anyone else could invent an address per attempt.
	TrustedProxies []netip.Prefix
}

var DefaultLimits = Limits{
	LoginPerIP:         Limit{30, 15 * time.Minute},
	LoginPerAccount:    Limit{10, 15 * time.Minute},
	RegisterPerIP:      Limit{10, time.Hour},
	RegisterPerAccount: Limit{3, time.Hour},
}

// LimitsFromEnv reads AUTH_LIMIT_* as "<attempts>/<window>", e.g. "10/15m",
// and TRUSTED_PROXIES as comma-separated CIDR ranges.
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
	if v := getenv("TRUSTED_PROXIES"); v != "" {
		for _, raw := range strings.Split(v, ",") {
			p, err := netip.ParsePrefix(strings.TrimSpace(raw))
			if err != nil {
				return Limits{}, fmt.Errorf("TRUSTED_PROXIES must look like 172.19.0.0/16, got %q", raw)
			}
			l.TrustedProxies = append(l.TrustedProxies, p)
		}
	}
	return l, nil
}

// limiterTimeout is how long a login may wait for Redis before it goes through unlimited.
const limiterTimeout = time.Second

// SetRateLimit turns the limits on. Without it nothing is limited, as in tests.
func (s *Service) SetRateLimit(limiter Limiter, limits Limits) {
	s.limiter, s.limits = limiter, limits
}

type check struct {
	name  string
	key   string
	limit Limit
}

// allowed counts the attempt against each check in order and answers 429 at the
// first one exceeded. The address goes first, so once it is blocked it can no
// longer use up the attempts of other accounts. If Redis is down the attempt
// goes through: a login outage would hurt every user, a missing limit only
// helps an attacker for that time.
func (s *Service) allowed(w http.ResponseWriter, r *http.Request, action string, checks ...check) bool {
	if s.limiter == nil {
		return true
	}
	ip := s.clientIP(r)
	ctx, cancel := context.WithTimeout(r.Context(), limiterTimeout)
	defer cancel()
	for _, c := range checks {
		ok, wait, err := s.limiter.Hit(ctx, action+":"+c.key, c.limit.Max, c.limit.Window)
		if err != nil {
			slog.Warn("auth: rate limit unavailable, attempt allowed", "action", action, "err", err)
			return true
		}
		if !ok {
			seconds := int(math.Ceil(wait.Seconds()))
			slog.Warn("auth: rate limited", "action", action, "limit", c.name, "ip", ip, "retry_after_s", seconds)
			w.Header().Set("Retry-After", strconv.Itoa(seconds))
			httpjson.Error(w, http.StatusTooManyRequests, "too_many_attempts")
			return false
		}
	}
	return true
}

func ipCheck(ip string, l Limit) check {
	return check{name: "ip", key: "ip:" + ip, limit: l}
}

// The address is hashed so Redis never holds e-mail addresses.
func accountCheck(email string, l Limit) check {
	// Same form as Login and Register, or "<bob@example.com>" would get its own counter.
	account, err := normalizeEmail(email)
	if err != nil {
		account = email
	}
	sum := sha256.Sum256([]byte(account))
	return check{name: "account", key: "account:" + hex.EncodeToString(sum[:16]), limit: l}
}

// clientIP reads X-Forwarded-For from the right, where our proxies write, and
// stops at the first address that is not one of them.
func (s *Service) clientIP(r *http.Request) string {
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	hops := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(hops) - 1; i >= 0 && s.trustedProxy(ip); i-- {
		hop, err := netip.ParseAddr(strings.TrimSpace(hops[i]))
		if err != nil {
			break
		}
		ip = hop.Unmap().String()
	}
	return ip
}

func (s *Service) trustedProxy(ip string) bool {
	addr, err := netip.ParseAddr(ip)
	return err == nil && slices.ContainsFunc(s.limits.TrustedProxies, func(p netip.Prefix) bool { return p.Contains(addr) })
}
