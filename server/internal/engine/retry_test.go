package engine

import (
	"testing"
	"time"
)

func TestRetryDelayStaysWithinJitterBounds(t *testing.T) {
	p := RetryPolicy{MaxAttempts: 6, BaseDelay: time.Second, MaxDelay: 10 * time.Second}
	ceilings := []time.Duration{time.Second, 2 * time.Second, 4 * time.Second, 8 * time.Second, 10 * time.Second}
	for i, want := range ceilings {
		attempt := i + 1
		if got := p.ceiling(attempt); got != want {
			t.Errorf("ceiling(%d) = %v, want %v", attempt, got, want)
		}
		var spread bool
		for range 200 {
			d := p.delay(attempt, 0)
			if d < 0 || d > want {
				t.Fatalf("delay(%d) = %v, outside [0, %v]", attempt, d, want)
			}
			spread = spread || d != p.delay(attempt, 0)
		}
		if !spread {
			t.Errorf("delay(%d) is not random", attempt)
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
