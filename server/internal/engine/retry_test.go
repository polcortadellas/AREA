package engine

import (
	"testing"
	"time"
)

func TestRetryDelayStaysWithinJitterBounds(t *testing.T) {
	p := RetryPolicy{MaxAttempts: 6, BaseDelay: time.Second, MaxDelay: 10 * time.Second}
	floor := 500 * time.Millisecond
	for i, want := range []time.Duration{time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second, 10 * time.Second} {
		attempt := i + 1
		if got := p.ceiling(attempt); got != want {
			t.Errorf("ceiling(%d) = %v, want %v", attempt, got, want)
		}
		var spread bool
		for range 200 {
			d := p.delay(attempt, 0)
			if d < floor || d > want {
				t.Fatalf("delay(%d) = %v, outside [%v, %v]", attempt, d, floor, want)
			}
			spread = spread || d != p.delay(attempt, 0)
		}
		if !spread {
			t.Errorf("delay(%d) is not random", attempt)
		}
		floor = want
	}
}

// ENG-RETRY criterion 1. The second policy reaches its cap at attempt 3 of 8.
func TestRetryDelaysGrow(t *testing.T) {
	for _, p := range []RetryPolicy{
		DefaultRetry,
		{MaxAttempts: 8, BaseDelay: 2 * time.Second, MaxDelay: 5 * time.Second},
	} {
		for range 1000 {
			var previous time.Duration
			for attempt := 1; attempt < p.MaxAttempts; attempt++ {
				d := p.delay(attempt, 0)
				if d < previous || (d == previous && d < p.MaxDelay) {
					t.Fatalf("%+v: the wait after attempt %d is %v, not longer than the %v before it", p, attempt, d, previous)
				}
				previous = d
			}
		}
	}
}

func TestRetryDelayRespectsRetryAfter(t *testing.T) {
	p := RetryPolicy{MaxAttempts: 3, BaseDelay: time.Second, MaxDelay: 2 * time.Second}
	for range 50 {
		if d := p.delay(1, 30*time.Second); d != 30*time.Second {
			t.Fatalf("delay = %v, want the provider's 30s", d)
		}
	}
}
