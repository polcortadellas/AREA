// Package ratelimit counts attempts per key in fixed windows kept in Redis, so
// every api replica shares the same counters.
package ratelimit

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

type Redis struct {
	client *redis.Client
	prefix string
}

func New(client *redis.Client) *Redis {
	return &Redis{client: client, prefix: "ratelimit:"}
}

// Hit counts one attempt for key. It returns false once more than limit
// attempts were made in the current window, with the time until it ends.
// The window starts at the first attempt and expires on its own, so nobody is
// locked out for longer than one window.
func (r *Redis) Hit(ctx context.Context, key string, limit int, window time.Duration) (bool, time.Duration, error) {
	k := r.prefix + key
	pipe := r.client.TxPipeline()
	count := pipe.Incr(ctx, k)
	pipe.Do(ctx, "PEXPIRE", k, window.Milliseconds(), "NX")
	ttl := pipe.PTTL(ctx, k)
	if _, err := pipe.Exec(ctx); err != nil {
		return true, 0, fmt.Errorf("ratelimit: %w", err)
	}
	if count.Val() <= int64(limit) {
		return true, 0, nil
	}
	wait := ttl.Val()
	if wait <= 0 {
		wait = window
	}
	return false, wait, nil
}
