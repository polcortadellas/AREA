package node

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"testing"
	"time"
)

func TestHTTPErrorRetriesOnly429And5xx(t *testing.T) {
	cases := map[int]bool{400: false, 401: false, 404: false, 422: false, 429: true, 500: true, 503: true}
	for status, want := range cases {
		err := HTTPError(&http.Response{StatusCode: status, Header: http.Header{}}, errors.New("boom"))
		if got, _ := Retryable(err); got != want {
			t.Errorf("status %d retryable = %v, want %v", status, got, want)
		}
	}
}

func TestRetryableNetworkErrors(t *testing.T) {
	netErr := &net.OpError{Op: "dial", Err: errors.New("connection refused")}
	for _, err := range []error{fmt.Errorf("discord: %w", netErr), context.DeadlineExceeded} {
		if ok, _ := Retryable(err); !ok {
			t.Errorf("%v not retryable", err)
		}
	}
	if ok, _ := Retryable(fmt.Errorf("%w: bad", ErrInvalidConfig)); ok {
		t.Error("a validation error is retryable")
	}
}

func TestRetryAfter(t *testing.T) {
	now := time.Date(2026, 12, 3, 10, 0, 0, 0, time.UTC)
	cases := map[string]time.Duration{
		"":                              0,
		"7":                             7 * time.Second,
		"-1":                            0,
		"soon":                          0,
		"Thu, 03 Dec 2026 10:00:30 GMT": 30 * time.Second,
		"Thu, 03 Dec 2026 09:00:00 GMT": 0,
	}
	for header, want := range cases {
		if got := retryAfter(header, now); got != want {
			t.Errorf("retryAfter(%q) = %v, want %v", header, got, want)
		}
	}
	err := HTTPError(&http.Response{StatusCode: 429, Header: http.Header{"Retry-After": {"3"}}}, errors.New("slow down"))
	if _, wait := Retryable(err); wait != 3*time.Second {
		t.Errorf("wait = %v, want 3s", wait)
	}
}
