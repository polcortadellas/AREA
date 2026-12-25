package api_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/polcortadellas/AREA/server/internal/engine"
)

// chain is a workflow body: a dummy.counter trigger "start", then reactions
// step1..stepN, each one linked to the one before. messages[i] is the config
// of step i+1.
func chain(messages ...string) string {
	nodes := []string{`{"id":"start","kind":"trigger","type":"dummy.counter","config":{}}`}
	edges := []string{}
	prev := "start"
	for i, m := range messages {
		id := fmt.Sprintf("step%d", i+1)
		nodes = append(nodes, fmt.Sprintf(`{"id":%q,"kind":"reaction","type":"dummy.echo","config":{"message":%q}}`, id, m))
		edges = append(edges, fmt.Sprintf(`{"from":%q,"to":%q}`, prev, id))
		prev = id
	}
	return `{"name":"Chain","nodes":[` + strings.Join(nodes, ",") + `],"edges":[` + strings.Join(edges, ",") + `]}`
}

type runStep struct {
	Status string         `json:"status"`
	Output map[string]any `json:"output"`
}

// saveAndRun saves body through the API, runs it once with payload and returns
// the steps of the run by node key.
func saveAndRun(t *testing.T, pool *pgxpool.Pool, body, payload string) map[string]runStep {
	t.Helper()
	c := newClient(t, pool, newUser(t, pool))
	var wf workflowBody
	if code := c.do(http.MethodPost, "/workflows", body, &wf); code != http.StatusCreated {
		t.Fatalf("create: %d, want 201", code)
	}
	var runID uuid.UUID
	if err := pool.QueryRow(t.Context(),
		`INSERT INTO runs (workflow_id, external_event_id, trigger_payload) VALUES ($1, 'e1', $2) RETURNING id`, wf.ID, payload,
	).Scan(&runID); err != nil {
		t.Fatal(err)
	}
	_ = engine.New(pool, registry()).Execute(t.Context(), runID)

	var detail struct {
		Steps []struct {
			NodeID string `json:"node_id"`
			runStep
		} `json:"steps"`
	}
	if code := c.do(http.MethodGet, "/runs/"+runID.String(), "", &detail); code != http.StatusOK {
		t.Fatalf("get run: %d", code)
	}
	steps := map[string]runStep{}
	for _, s := range detail.Steps {
		steps[s.NodeID] = s.runStep
	}
	return steps
}

// The data model has no limit on reactions: 25 chained ones are saved and run,
// each reading the output of the one before.
func TestLongChainOfReactions(t *testing.T) {
	const n = 25
	messages := []string{"{{ start.count }}"}
	for i := 2; i <= n; i++ {
		messages = append(messages, fmt.Sprintf("{{ step%d.message }}+", i-1))
	}

	steps := saveAndRun(t, triggerPool(t), chain(messages...), `{"count": 7}`)
	if len(steps) != n+1 {
		t.Fatalf("%d steps recorded, want %d", len(steps), n+1)
	}
	for id, s := range steps {
		if s.Status != "SUCCEEDED" {
			t.Errorf("%s = %s, want SUCCEEDED", id, s.Status)
		}
	}
	want := "7" + strings.Repeat("+", n-1)
	if got := steps[fmt.Sprintf("step%d", n)].Output["message"]; got != want {
		t.Errorf("last message = %v, want %q", got, want)
	}
}

// When step 2 of 4 fails, steps 3 and 4 are recorded as SKIPPED.
func TestFailedStepSkipsTheRest(t *testing.T) {
	// dummy.counter declares count as required, and this payload has none.
	body := chain("first", "{{ start.count }}", "{{ step2.message }}", "{{ step3.message }}")
	steps := saveAndRun(t, triggerPool(t), body, `{}`)

	want := map[string]string{"start": "SUCCEEDED", "step1": "SUCCEEDED", "step2": "FAILED", "step3": "SKIPPED", "step4": "SKIPPED"}
	for id, status := range want {
		if steps[id].Status != status {
			t.Errorf("%s = %s, want %s", id, steps[id].Status, status)
		}
	}
}
