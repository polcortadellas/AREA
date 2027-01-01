// Command area is the single AREA server binary. It runs in one of three
// roles, chosen with the ROLE environment variable (or the -role flag):
//
//   - api:       REST API, OAuth/OIDC callbacks and webhooks
//   - scheduler: single-leader polling loop
//   - worker:    workflow run executor
//
// See docs/ARCHITECTURE.md (modular monolith, one binary, three roles).
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/polcortadellas/AREA/server/internal/auth"
	"github.com/polcortadellas/AREA/server/internal/connectors"
	"github.com/polcortadellas/AREA/server/internal/db"
	"github.com/polcortadellas/AREA/server/internal/engine"
	"github.com/polcortadellas/AREA/server/internal/mail"
	"github.com/polcortadellas/AREA/server/internal/node"
	"github.com/polcortadellas/AREA/server/internal/oauth"
	"github.com/polcortadellas/AREA/server/internal/queue"
	"github.com/polcortadellas/AREA/server/internal/ratelimit"
	"github.com/polcortadellas/AREA/server/internal/scheduler"
	"github.com/polcortadellas/AREA/server/internal/seal"
	"github.com/polcortadellas/AREA/server/internal/sso"
	"github.com/polcortadellas/AREA/server/internal/worker"
)

// commit is set at build time (see Dockerfile). The version comes from AREA_VERSION
// instead, because a release reuses the image already built for its commit.
var commit = "dev"

func main() {
	if err := run(); err != nil {
		slog.Error("fatal", "err", err)
		os.Exit(1)
	}
}

func run() error {
	role := flag.String("role", envOr("ROLE", "api"), "runtime role: api, scheduler, worker, or reseal (one-shot token re-encryption)")
	flag.Parse()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	slog.Info("starting", "role", *role)

	keys, err := seal.FromEnv(os.Getenv)
	if err != nil {
		return err
	}
	slog.Info("token encryption", "key_id", keys.KeyID(), "old_key", keys.HasOldKey())

	switch *role {
	case "api":
		return runAPI(ctx, envOr("API_ADDR", ":8080"), keys)
	case "worker":
		return runWorker(ctx, keys)
	case "scheduler":
		return runScheduler(ctx, keys)
	case "reseal":
		return runReseal(ctx, keys)
	default:
		return fmt.Errorf("unknown role %q (want api, scheduler, worker or reseal)", *role)
	}
}

func runWorker(ctx context.Context, keys *seal.Keyring) error {
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		return errors.New("DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		return fmt.Errorf("database: %w", err)
	}
	defer pool.Close()

	redisOpt, err := redis.ParseURL(os.Getenv("REDIS_URL"))
	if err != nil {
		return fmt.Errorf("REDIS_URL: %w", err)
	}
	redisClient := redis.NewClient(redisOpt)
	defer func() { _ = redisClient.Close() }()

	concurrency, err := strconv.Atoi(envOr("WORKER_CONCURRENCY", "4"))
	if err != nil || concurrency < 1 {
		return fmt.Errorf("WORKER_CONCURRENCY must be a positive integer")
	}

	registry := node.NewRegistry()
	connectors.Register(registry, smtpSender())
	exec := engine.New(pool, registry)
	exec.Credentials = tokenSource(pool, redisClient, keys)
	if exec.Retry.MaxAttempts, err = strconv.Atoi(envOr("RETRY_MAX_ATTEMPTS", "5")); err != nil || exec.Retry.MaxAttempts < 1 {
		return fmt.Errorf("RETRY_MAX_ATTEMPTS must be a positive integer")
	}
	if exec.Retry.BaseDelay, err = time.ParseDuration(envOr("RETRY_BASE_DELAY", "2s")); err != nil || exec.Retry.BaseDelay <= 0 {
		return fmt.Errorf("RETRY_BASE_DELAY must be a positive duration such as 2s")
	}
	if exec.Retry.MaxDelay, err = time.ParseDuration(envOr("RETRY_MAX_DELAY", "1m")); err != nil || exec.Retry.MaxDelay < exec.Retry.BaseDelay {
		return fmt.Errorf("RETRY_MAX_DELAY must be a duration such as 1m, not below RETRY_BASE_DELAY")
	}
	hostname, _ := os.Hostname()
	w := worker.New(pool, redisClient, exec, fmt.Sprintf("%s-%d", hostname, os.Getpid()))
	if w.RunTimeout, err = time.ParseDuration(envOr("RUN_TIMEOUT", "5m")); err != nil || w.RunTimeout <= 0 {
		return fmt.Errorf("RUN_TIMEOUT must be a positive duration such as 5m")
	}

	slog.Info("worker starting", "concurrency", concurrency, "retry_max_attempts", exec.Retry.MaxAttempts,
		"retry_base_delay", exec.Retry.BaseDelay, "retry_max_delay", exec.Retry.MaxDelay, "run_timeout", w.RunTimeout)
	return w.Run(ctx, concurrency)
}

func tokenSource(pool *pgxpool.Pool, redisClient *redis.Client, keys *seal.Keyring) *oauth.Service {
	apiBaseURL := envOr("API_BASE_URL", "http://localhost:8080")
	return oauth.New(pool, redisClient, oauth.ProvidersFromEnv(os.Getenv, apiBaseURL), keys, envOr("WEB_BASE_URL", "http://localhost:8081"), apiBaseURL)
}

func runReseal(ctx context.Context, keys *seal.Keyring) error {
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		return errors.New("DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		return fmt.Errorf("database: %w", err)
	}
	defer pool.Close()

	rep, err := oauth.New(pool, nil, nil, keys, "", "").Reseal(ctx)
	slog.Info("tokens resealed", "key_id", keys.KeyID(), "resealed", rep.Resealed,
		"plaintext", rep.Plaintext, "current", rep.Current, "unreadable", rep.Unreadable)
	if err != nil {
		return err
	}
	if rep.Unreadable > 0 {
		return fmt.Errorf("%d tokens could not be decrypted and were left as they are: set %s if they use the previous key, otherwise their users must link the service again", rep.Unreadable, seal.EnvOldKey)
	}
	return nil
}

func runScheduler(ctx context.Context, keys *seal.Keyring) error {
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		return errors.New("DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		return fmt.Errorf("database: %w", err)
	}
	defer pool.Close()

	redisOpt, err := redis.ParseURL(os.Getenv("REDIS_URL"))
	if err != nil {
		return fmt.Errorf("REDIS_URL: %w", err)
	}
	redisClient := redis.NewClient(redisOpt)
	defer func() { _ = redisClient.Close() }()

	registry := node.NewRegistry()
	connectors.Register(registry, smtpSender())

	s := scheduler.New(pool, registry, queue.NewStreams(redisClient))
	s.Credentials = tokenSource(pool, redisClient, keys)
	if s.RetryEvery, err = time.ParseDuration(envOr("SCHEDULER_LOCK_RETRY", "500ms")); err != nil || s.RetryEvery <= 0 {
		return fmt.Errorf("SCHEDULER_LOCK_RETRY must be a positive duration such as 500ms")
	}
	if s.PollEvery, err = time.ParseDuration(envOr("SCHEDULER_POLL_EVERY", "30s")); err != nil || s.PollEvery <= 0 {
		return fmt.Errorf("SCHEDULER_POLL_EVERY must be a positive duration such as 30s")
	}

	slog.Info("scheduler starting", "lock_retry", s.RetryEvery, "poll_every", s.PollEvery)
	return s.Run(ctx)
}

func runAPI(ctx context.Context, addr string, keys *seal.Keyring) error {
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		return errors.New("DATABASE_URL is not set")
	}
	if err := db.Migrate(dbURL); err != nil {
		return fmt.Errorf("migrate: %w", err)
	}

	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		return fmt.Errorf("database: %w", err)
	}
	defer pool.Close()

	jwtTTL, err := time.ParseDuration(envOr("JWT_TTL", "1h"))
	if err != nil {
		return fmt.Errorf("JWT_TTL: %w", err)
	}
	tokens, err := auth.NewTokens(os.Getenv("JWT_SECRET"), jwtTTL)
	if err != nil {
		return err
	}
	sender := smtpSender()
	webBaseURL := envOr("WEB_BASE_URL", "http://localhost:8081")
	authSvc, err := auth.NewService(pool, tokens, sender, webBaseURL)
	if err != nil {
		return err
	}

	redisOpt, err := redis.ParseURL(os.Getenv("REDIS_URL"))
	if err != nil {
		return fmt.Errorf("REDIS_URL: %w", err)
	}
	// Without it go-redis ignores the deadline of the login limits, and a hung Redis blocks the login.
	redisOpt.ContextTimeoutEnabled = true
	redisClient := redis.NewClient(redisOpt)
	defer func() { _ = redisClient.Close() }()
	runQueue := queue.NewStreams(redisClient)

	limits, err := auth.LimitsFromEnv(os.Getenv)
	if err != nil {
		return err
	}
	authSvc.SetRateLimit(ratelimit.New(redisClient), limits)
	slog.Info("auth rate limits", "login_ip", limits.LoginPerIP, "login_account", limits.LoginPerAccount,
		"register_ip", limits.RegisterPerIP, "register_account", limits.RegisterPerAccount,
		"trusted_proxies", limits.TrustedProxies)

	apiBaseURL := envOr("API_BASE_URL", "http://localhost:8080")
	linker := oauth.New(pool, redisClient, oauth.ProvidersFromEnv(os.Getenv, apiBaseURL), keys, webBaseURL, apiBaseURL)
	slog.Info("oauth providers", "configured", linker.Configured())
	// Stopped and awaited before the deferred closes of the pool and Redis.
	refreshCtx, stopRefresh := context.WithCancel(ctx)
	refreshDone := make(chan struct{})
	go func() {
		defer close(refreshDone)
		linker.RunRefresher(refreshCtx)
	}()
	defer func() {
		stopRefresh()
		<-refreshDone
	}()

	google := sso.NewGoogle(sso.Config{
		ClientID:        os.Getenv("GOOGLE_CLIENT_ID"),
		ClientSecret:    os.Getenv("GOOGLE_CLIENT_SECRET"),
		APIBaseURL:      apiBaseURL,
		WebBaseURL:      webBaseURL,
		AndroidClientID: os.Getenv("GOOGLE_ANDROID_CLIENT_ID"),
		Endpoints:       sso.GoogleEndpoints,
	}, redisClient, authSvc)
	slog.Info("google sign-in", "configured", google.Configured())

	registry := node.NewRegistry()
	connectors.Register(registry, sender)

	handler, _ := newAPIHandler(apiDeps{
		pool:        pool,
		redis:       redisClient,
		tokens:      tokens,
		auth:        authSvc,
		linker:      linker,
		google:      google,
		registry:    registry,
		runQueue:    runQueue,
		corsOrigins: strings.Split(envOr("CORS_ORIGINS", webBaseURL), ","),
	})
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}

	errc := make(chan error, 1)
	go func() {
		slog.Info("api listening", "addr", addr)
		errc <- srv.ListenAndServe()
	}()

	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func smtpSender() mail.SMTP {
	return mail.SMTP{
		Addr: net.JoinHostPort(envOr("SMTP_HOST", "localhost"), envOr("SMTP_PORT", "1025")),
		From: envOr("SMTP_FROM", "AREA <no-reply@area.local>"),
	}
}

func envOr(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}
