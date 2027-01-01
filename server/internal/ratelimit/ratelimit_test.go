package ratelimit_test

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"os"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/polcortadellas/AREA/server/internal/ratelimit"
)

func client(t *testing.T) *redis.Client {
	t.Helper()
	url := os.Getenv("REDIS_URL")
	if url == "" {
		t.Skip("REDIS_URL not set")
	}
	opt, err := redis.ParseURL(url)
	if err != nil {
		t.Fatal(err)
	}
	c := redis.NewClient(opt)
	t.Cleanup(func() { _ = c.Close() })
	return c
}

func key() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return "test:" + hex.EncodeToString(b)
}

func TestHitAllowsUpToTheLimit(t *testing.T) {
	limiter := ratelimit.New(client(t))
	ctx, k := context.Background(), key()

	for i := 1; i <= 3; i++ {
		if ok, _, err := limiter.Hit(ctx, k, 3, time.Minute); err != nil || !ok {
			t.Fatalf("attempt %d: ok %v, err %v", i, ok, err)
		}
	}
	ok, wait, err := limiter.Hit(ctx, k, 3, time.Minute)
	if err != nil || ok {
		t.Fatalf("attempt 4: ok %v, err %v, want refused", ok, err)
	}
	if wait <= 0 || wait > time.Minute {
		t.Errorf("wait = %v, want within the window", wait)
	}
}

// Nobody is locked out for good: the counter disappears with its window.
func TestTheWindowExpiresOnItsOwn(t *testing.T) {
	limiter := ratelimit.New(client(t))
	ctx, k := context.Background(), key()

	_, _, _ = limiter.Hit(ctx, k, 1, 200*time.Millisecond)
	if ok, _, _ := limiter.Hit(ctx, k, 1, 200*time.Millisecond); ok {
		t.Fatal("second attempt allowed, want refused")
	}
	time.Sleep(500 * time.Millisecond)
	if ok, _, err := limiter.Hit(ctx, k, 1, 200*time.Millisecond); err != nil || !ok {
		t.Errorf("after the window: ok %v, err %v, want allowed", ok, err)
	}
}

// Attempts over the limit must not push the end of the window further away.
func TestRefusedAttemptsDoNotExtendTheWindow(t *testing.T) {
	limiter := ratelimit.New(client(t))
	ctx, k := context.Background(), key()

	_, _, _ = limiter.Hit(ctx, k, 1, time.Second)
	_, first, _ := limiter.Hit(ctx, k, 1, time.Second)
	time.Sleep(200 * time.Millisecond)
	_, later, _ := limiter.Hit(ctx, k, 1, time.Second)
	if later >= first {
		t.Errorf("wait went from %v to %v, want it to shrink", first, later)
	}
}

func TestKeysAreIndependent(t *testing.T) {
	limiter := ratelimit.New(client(t))
	ctx := context.Background()
	a, b := key(), key()

	_, _, _ = limiter.Hit(ctx, a, 1, time.Minute)
	if ok, _, _ := limiter.Hit(ctx, a, 1, time.Minute); ok {
		t.Fatal("a: second attempt allowed")
	}
	if ok, _, err := limiter.Hit(ctx, b, 1, time.Minute); err != nil || !ok {
		t.Errorf("b refused because of a: ok %v, err %v", ok, err)
	}
}
