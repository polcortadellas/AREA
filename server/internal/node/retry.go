package node

import (
	"context"
	"errors"
	"net"
	"net/http"
	"strconv"
	"time"
)

// RetryableError marks a provider failure worth trying again, such as a 429 or a 5xx.
// RetryAfter is the wait the provider asked for, zero when it gave none.
type RetryableError struct {
	Err        error
	RetryAfter time.Duration
}

func (e *RetryableError) Error() string { return e.Err.Error() }
func (e *RetryableError) Unwrap() error { return e.Err }

// HTTPError wraps err, built from a non-2xx answer, as retryable when the status is 429 or 5xx.
func HTTPError(resp *http.Response, err error) error {
	if resp.StatusCode != http.StatusTooManyRequests && resp.StatusCode < 500 {
		return err
	}
	return &RetryableError{Err: err, RetryAfter: retryAfter(resp.Header.Get("Retry-After"), time.Now())}
}

// Retry-After is either a number of seconds or an HTTP date.
func retryAfter(v string, now time.Time) time.Duration {
	if s, err := strconv.Atoi(v); err == nil && s > 0 {
		return time.Duration(s) * time.Second
	}
	if t, err := http.ParseTime(v); err == nil && t.After(now) {
		return t.Sub(now)
	}
	return 0
}

// Retryable says whether err is transient (a RetryableError, a timeout or a network
// error) and how long the provider asked to wait. Anything else fails at once.
func Retryable(err error) (bool, time.Duration) {
	var r *RetryableError
	if errors.As(err, &r) {
		return true, r.RetryAfter
	}
	var netErr net.Error
	return errors.As(err, &netErr) || errors.Is(err, context.DeadlineExceeded), 0
}
