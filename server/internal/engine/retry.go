package engine

import (
	"math/rand/v2"
	"time"
)

// RetryPolicy bounds the attempts of a reaction that fails with a transient error.
// MaxAttempts counts the first try, so 1 turns retries off.
type RetryPolicy struct {
	MaxAttempts int
	BaseDelay   time.Duration
	MaxDelay    time.Duration
}

var DefaultRetry = RetryPolicy{MaxAttempts: 5, BaseDelay: 2 * time.Second, MaxDelay: time.Minute}

// ceiling is base * 2^(attempt-1), capped at MaxDelay, for the wait after attempt.
func (p RetryPolicy) ceiling(attempt int) time.Duration {
	d := p.BaseDelay
	for i := 1; i < attempt && d < p.MaxDelay; i++ {
		d *= 2
	}
	return min(d, p.MaxDelay)
}

// delay is "full jitter": a random wait in [0, ceiling], so runs that failed
// together do not all hit the provider again at the same instant. A provider's
// Retry-After is a minimum.
func (p RetryPolicy) delay(attempt int, retryAfter time.Duration) time.Duration {
	return max(rand.N(p.ceiling(attempt)+1), retryAfter) //nolint:gosec // jitter needs no secrecy
}
