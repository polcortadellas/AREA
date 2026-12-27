package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	apispec "github.com/polcortadellas/AREA/server/api"
	"github.com/polcortadellas/AREA/server/internal/auth"
	"github.com/polcortadellas/AREA/server/internal/connectors"
	"github.com/polcortadellas/AREA/server/internal/db"
	"github.com/polcortadellas/AREA/server/internal/node"
	"github.com/polcortadellas/AREA/server/internal/oauth"
	"github.com/polcortadellas/AREA/server/internal/queue"
	"github.com/polcortadellas/AREA/server/internal/seal"
	"github.com/polcortadellas/AREA/server/internal/sso"
)

// Routes that serve the documentation itself rather than the API.
var undocumented = []string{"GET /openapi.yaml", "GET /docs"}

// F-12: every response of the real API matches openapi.yaml, and the routes in
// the code and in the spec are the same.
func TestAPIMatchesOpenAPI(t *testing.T) {
	c := newContract(t)

	c.call("GET /ping", "/ping", nil, 200)
	c.call("GET /version", "/version", nil, 200)
	c.call("GET /about.json", "/about.json", nil, 200)
	// The test database has no scheduler holding the lock.
	c.call("GET /healthz", "/healthz", nil, 503)

	// Accounts
	c.call("POST /auth/register", "/auth/register", map[string]string{"email": "not-an-email", "password": "long-enough"}, 400)
	c.call("POST /auth/register", "/auth/register", map[string]string{"email": "contract@example.com", "password": "long-enough"}, 202)
	c.call("POST /auth/verify-email", "/auth/verify-email", map[string]string{"token": "unknown"}, 400)
	c.call("POST /auth/login", "/auth/login", map[string]string{"email": "contract@example.com", "password": "long-enough"}, 403)
	var session struct {
		AccessToken string `json:"access_token"`
	}
	c.decode(c.call("POST /auth/verify-email", "/auth/verify-email", map[string]string{"token": c.mail.token(t)}, 200), &session)
	c.call("POST /auth/login", "/auth/login", map[string]string{"email": "contract@example.com", "password": "wrong-password"}, 401)
	c.call("POST /auth/login", "/auth/login", map[string]string{"email": "contract@example.com", "password": "long-enough"}, 200)
	c.call("GET /auth/me", "/auth/me", nil, 401)
	c.token = session.AccessToken
	c.call("GET /auth/me", "/auth/me", nil, 200)
	c.call("POST /auth/logout", "/auth/logout", nil, 403, func(r *http.Request) { r.Header.Del("X-Requested-With") })
	c.call("POST /auth/logout", "/auth/logout", nil, 204)

	// Google sign-in: no client is configured here, so the browser is sent back with an error and the app gets 503.
	c.call("GET /auth/google/start", "/auth/google/start", nil, 302)
	c.call("GET /auth/google/callback", "/auth/google/callback?state=unknown&code=x", nil, 302)
	c.call("GET /auth/google/mobile", "/auth/google/mobile", nil, 503)
	c.call("POST /auth/google/mobile", "/auth/google/mobile", map[string]string{"id_token": "x", "nonce": "n"}, 503)

	// Linked services: no OAuth app is configured here, so linking stops early.
	c.call("GET /services", "/services", nil, 200)
	c.call("POST /services/{service}/authorize", "/services/github/authorize", nil, 404)
	c.call("GET /services/{service}/callback", "/services/github/callback?state=unknown&code=x", nil, 302)
	c.call("DELETE /services/{service}", "/services/github", nil, 404)

	// Workflows and runs
	graph := map[string]any{
		"name": "contract",
		"nodes": []map[string]any{
			{"id": "start", "kind": "trigger", "type": "dummy.counter", "config": map[string]any{}},
			{"id": "echo", "kind": "reaction", "type": "dummy.echo", "config": map[string]any{"message": "Event {{ trigger.count }}"}},
		},
		"edges": []map[string]any{{"from": "start", "to": "echo"}},
	}
	broken := map[string]any{"name": "broken", "nodes": []map[string]any{
		{"id": "echo", "kind": "reaction", "type": "dummy.echo", "config": map[string]any{"message": "{{ trigger.nope }}"}},
	}, "edges": []any{}}
	c.call("POST /workflows", "/workflows", "{not json", 400)
	c.call("POST /workflows", "/workflows", broken, 422)
	var created struct {
		ID string `json:"id"`
	}
	c.decode(c.call("POST /workflows", "/workflows", graph, 201), &created)
	wf := "/workflows/" + created.ID
	missing := "/workflows/00000000-0000-0000-0000-000000000000"

	c.call("GET /workflows", "/workflows", nil, 200)
	c.call("GET /workflows/{workflowId}", wf, nil, 200)
	c.call("GET /workflows/{workflowId}", missing, nil, 404)
	graph["name"] = "contract v2"
	c.call("PUT /workflows/{workflowId}", wf, graph, 200)
	c.call("PUT /workflows/{workflowId}", wf, broken, 422)
	c.call("PATCH /workflows/{workflowId}", wf, map[string]any{"enabled": false}, 200)
	var run struct {
		ID string `json:"id"`
	}
	c.decode(c.call("POST /workflows/{workflowId}/trigger", wf+"/trigger", nil, 202), &run)
	c.call("POST /workflows/{workflowId}/trigger", missing+"/trigger", nil, 404)
	c.call("GET /workflows/{workflowId}/runs", wf+"/runs", nil, 200)
	c.call("GET /workflows/{workflowId}/runs", wf+"/runs?limit=0", nil, 400)
	c.call("GET /runs/{runId}", "/runs/"+run.ID, nil, 200)
	c.call("GET /runs/{runId}", "/runs/00000000-0000-0000-0000-000000000000", nil, 404)
	c.call("POST /runs/{runId}/replay", "/runs/"+run.ID+"/replay", nil, 409)
	c.call("POST /runs/{runId}/replay", "/runs/00000000-0000-0000-0000-000000000000/replay", nil, 404)
	if _, err := c.pool.Exec(c.t.Context(), `UPDATE runs SET status = 'DEAD' WHERE id = $1`, run.ID); err != nil {
		t.Fatal(err)
	}
	if body := c.call("GET /runs/dead", "/runs/dead", nil, 200); !strings.Contains(string(body), run.ID) {
		t.Errorf("dead run missing from /runs/dead: %s", body)
	}
	c.call("POST /runs/{runId}/replay", "/runs/"+run.ID+"/replay", nil, 202)
	c.call("DELETE /workflows/{workflowId}", wf, nil, 204)
	c.call("DELETE /workflows/{workflowId}", wf, nil, 404)

	c.checkRoutes()
}

type contract struct {
	t        *testing.T
	pool     *pgxpool.Pool
	doc      *openapi3.T
	handler  http.Handler
	patterns []string
	mail     *inbox
	token    string
	covered  map[string]bool
}

func newContract(t *testing.T) *contract {
	t.Helper()
	pool := testDatabase(t)
	redisURL := os.Getenv("REDIS_URL")
	if redisURL == "" {
		t.Skip("REDIS_URL not set (use a throwaway Redis)")
	}
	opt, err := redis.ParseURL(redisURL)
	if err != nil {
		t.Fatal(err)
	}
	redisClient := redis.NewClient(opt)
	t.Cleanup(func() { _ = redisClient.Close() })

	loader := openapi3.NewLoader()
	doc, err := loader.LoadFromData(apispec.Spec)
	if err != nil {
		t.Fatal(err)
	}
	if err := doc.Validate(loader.Context); err != nil {
		t.Fatalf("openapi.yaml is invalid: %v", err)
	}

	tokens, err := auth.NewTokens(strings.Repeat("s", auth.MinSecretLen), time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	mail := &inbox{}
	authSvc, err := auth.NewService(pool, tokens, mail, "http://web.test")
	if err != nil {
		t.Fatal(err)
	}
	keys, err := seal.New(bytes.Repeat([]byte{7}, seal.KeySize), nil)
	if err != nil {
		t.Fatal(err)
	}
	registry := node.NewRegistry()
	connectors.Register(registry, nil)
	connectors.RegisterDummy(registry)
	handler, patterns := newAPIHandler(apiDeps{
		pool:   pool,
		redis:  redisClient,
		tokens: tokens,
		auth:   authSvc,
		linker: oauth.New(pool, redisClient, map[string]oauth.Provider{}, keys, "http://web.test", "http://api.test"),
		google: sso.NewGoogle(sso.Config{
			APIBaseURL: "http://api.test", WebBaseURL: "http://web.test", Endpoints: sso.GoogleEndpoints,
		}, redisClient, authSvc),
		registry: registry,
		runQueue: queue.NewStreams(redisClient),
	})
	return &contract{t: t, pool: pool, doc: doc, handler: handler, patterns: patterns, mail: mail, covered: map[string]bool{}}
}

// call sends a request to the API, checks the status, and validates the
// response against operation op ("METHOD /template") of openapi.yaml.
func (c *contract) call(op, target string, body any, want int, edit ...func(*http.Request)) []byte {
	c.t.Helper()
	method, tmpl, _ := strings.Cut(op, " ")
	item := c.doc.Paths.Value(tmpl)
	if item == nil || item.GetOperation(method) == nil {
		c.t.Fatalf("%s is not in openapi.yaml", op)
	}

	var payload io.Reader
	if s, ok := body.(string); ok {
		payload = strings.NewReader(s)
	} else if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			c.t.Fatal(err)
		}
		payload = bytes.NewReader(data)
	}
	req := httptest.NewRequestWithContext(c.t.Context(), method, target, payload)
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("X-Requested-With", "contract-test")
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	for _, f := range edit {
		f(req)
	}

	rec := httptest.NewRecorder()
	c.handler.ServeHTTP(rec, req)
	got := rec.Body.Bytes()
	if rec.Code != want {
		c.t.Fatalf("%s %s: got %d (%s), want %d", method, target, rec.Code, got, want)
	}

	route := &routers.Route{Spec: c.doc, Path: tmpl, PathItem: item, Method: method, Operation: item.GetOperation(method)}
	input := &openapi3filter.ResponseValidationInput{
		RequestValidationInput: &openapi3filter.RequestValidationInput{
			Request: req, PathParams: pathParams(tmpl, req.URL.Path), Route: route,
		},
		Status:  rec.Code,
		Header:  rec.Header(),
		Body:    io.NopCloser(bytes.NewReader(got)),
		Options: &openapi3filter.Options{IncludeResponseStatus: true, MultiError: true},
	}
	if err := openapi3filter.ValidateResponse(c.t.Context(), input); err != nil {
		c.t.Errorf("%s %s -> %d does not match openapi.yaml:\n%v\nbody: %s", method, target, rec.Code, err, got)
	}
	c.covered[op] = true
	return got
}

func (c *contract) decode(body []byte, v any) {
	c.t.Helper()
	if err := json.Unmarshal(body, v); err != nil {
		c.t.Fatal(err)
	}
}

// checkRoutes fails on a route the code serves but the spec does not
// describe, on a documented operation the code does not serve, and on one
// this test never called.
func (c *contract) checkRoutes() {
	c.t.Helper()
	var documented []string
	for path, item := range c.doc.Paths.Map() {
		for method := range item.Operations() {
			documented = append(documented, method+" "+path)
		}
	}
	for _, p := range c.patterns {
		if !slices.Contains(documented, p) && !slices.Contains(undocumented, p) {
			c.t.Errorf("route %s is served but not described in openapi.yaml", p)
		}
	}
	for _, op := range documented {
		if !slices.Contains(c.patterns, op) {
			c.t.Errorf("%s is in openapi.yaml but the server has no such route", op)
		}
		if !c.covered[op] {
			c.t.Errorf("%s is never called by this test, so its responses are not checked", op)
		}
	}
}

// pathParams reads {name} segments of tmpl from the request path.
func pathParams(tmpl, path string) map[string]string {
	params := map[string]string{}
	want, got := strings.Split(tmpl, "/"), strings.Split(path, "/")
	for i, seg := range want {
		if i < len(got) && strings.HasPrefix(seg, "{") {
			params[strings.Trim(seg, "{}")] = got[i]
		}
	}
	return params
}

// inbox keeps the last confirmation e-mail instead of sending it.
type inbox struct {
	mu   sync.Mutex
	last string
}

func (i *inbox) Send(_ context.Context, _, _, body string) error {
	i.mu.Lock()
	defer i.mu.Unlock()
	i.last = body
	return nil
}

var tokenRe = regexp.MustCompile(`token=([^\s"&<]+)`)

func (i *inbox) token(t *testing.T) string {
	t.Helper()
	i.mu.Lock()
	defer i.mu.Unlock()
	m := tokenRe.FindStringSubmatch(i.last)
	if m == nil {
		t.Fatalf("no token in the confirmation e-mail: %q", i.last)
	}
	token, err := url.QueryUnescape(m[1])
	if err != nil {
		t.Fatal(err)
	}
	return token
}

// testDatabase returns a pool on a fresh, migrated database dropped after the test.
func testDatabase(t *testing.T) *pgxpool.Pool {
	t.Helper()
	base := os.Getenv("DATABASE_URL")
	if base == "" {
		t.Skip("DATABASE_URL not set (use a throwaway PostgreSQL)")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, base)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = admin.Close(ctx) }()

	b := make([]byte, 6)
	_, _ = rand.Read(b)
	name := "area_contract_test_" + hex.EncodeToString(b)
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		conn, err := pgx.Connect(context.Background(), base)
		if err == nil {
			_, _ = conn.Exec(context.Background(), "DROP DATABASE "+name+" WITH (FORCE)")
			_ = conn.Close(context.Background())
		}
	})
	u, _ := url.Parse(base)
	u.Path = "/" + name
	if err := db.Migrate(u.String()); err != nil {
		t.Fatal(err)
	}
	pool, err := pgxpool.New(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}
