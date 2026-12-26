package main

import (
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/polcortadellas/AREA/server/internal/api"
	"github.com/polcortadellas/AREA/server/internal/auth"
	"github.com/polcortadellas/AREA/server/internal/health"
	"github.com/polcortadellas/AREA/server/internal/httpjson"
	"github.com/polcortadellas/AREA/server/internal/node"
	"github.com/polcortadellas/AREA/server/internal/oauth"
	"github.com/polcortadellas/AREA/server/internal/queue"
	"github.com/polcortadellas/AREA/server/internal/scheduler"
	"github.com/polcortadellas/AREA/server/internal/sso"
	"github.com/polcortadellas/AREA/server/internal/worker"
)

type apiDeps struct {
	pool        *pgxpool.Pool
	redis       *redis.Client
	tokens      *auth.Tokens
	auth        *auth.Service
	linker      *oauth.Service
	google      *sso.Google
	registry    *node.Registry
	runQueue    api.RunQueue
	corsOrigins []string
}

// routeRecorder remembers every pattern registered on the mux.
type routeRecorder struct {
	*http.ServeMux
	patterns []string
}

func (m *routeRecorder) Handle(pattern string, h http.Handler) {
	m.patterns = append(m.patterns, pattern)
	m.ServeMux.Handle(pattern, h)
}

func (m *routeRecorder) HandleFunc(pattern string, h func(http.ResponseWriter, *http.Request)) {
	m.Handle(pattern, http.HandlerFunc(h))
}

// newAPIHandler wires every route of the api role. It also returns the
// patterns, which the contract test compares with openapi.yaml.
func newAPIHandler(d apiDeps) (http.Handler, []string) {
	mux := &routeRecorder{ServeMux: http.NewServeMux()}
	d.auth.Routes(mux)
	d.google.Routes(mux)
	d.linker.Routes(mux, d.tokens)
	mux.HandleFunc("GET /ping", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("pong\n"))
	})
	mux.HandleFunc("GET /version", func(w http.ResponseWriter, _ *http.Request) {
		httpjson.Write(w, http.StatusOK, map[string]string{"version": envOr("AREA_VERSION", "dev"), "commit": commit})
	})
	checker := health.Checker{
		Pool: d.pool, Redis: d.redis,
		Stream: queue.Stream, Group: worker.Group, LockKey: scheduler.DefaultLockKey,
	}
	if d.google.Configured() {
		checker.OIDC = sso.GoogleEndpoints.JWKSURL
	}
	mux.Handle("GET /healthz", checker)
	mux.Handle("GET /workflows", d.tokens.RequireAuth(api.ListWorkflows(d.pool)))
	mux.Handle("POST /workflows", d.tokens.RequireAuth(api.CreateWorkflow(d.pool, d.registry)))
	mux.Handle("GET /workflows/{workflowId}", d.tokens.RequireAuth(api.GetWorkflow(d.pool)))
	mux.Handle("PUT /workflows/{workflowId}", d.tokens.RequireAuth(api.ReplaceWorkflow(d.pool, d.registry)))
	mux.Handle("PATCH /workflows/{workflowId}", d.tokens.RequireAuth(api.UpdateWorkflow(d.pool)))
	mux.Handle("DELETE /workflows/{workflowId}", d.tokens.RequireAuth(api.DeleteWorkflow(d.pool)))
	mux.Handle("POST /workflows/{workflowId}/trigger", d.tokens.RequireAuth(api.TriggerWorkflow(d.pool, d.runQueue)))
	mux.Handle("GET /workflows/{workflowId}/runs", d.tokens.RequireAuth(api.ListRuns(d.pool)))
	mux.Handle("GET /runs/{runId}", d.tokens.RequireAuth(api.GetRun(d.pool)))
	mux.Handle("GET /runs/dead", d.tokens.RequireAuth(api.ListDeadRuns(d.pool)))
	mux.Handle("POST /runs/{runId}/replay", d.tokens.RequireAuth(api.ReplayRun(d.pool, d.runQueue)))
	mux.Handle("GET /about.json", api.About(d.registry))
	mux.Handle("GET /openapi.yaml", api.OpenAPISpec())
	mux.Handle("GET /docs", api.Docs())
	return api.CORS(d.corsOrigins, mux), mux.patterns
}
