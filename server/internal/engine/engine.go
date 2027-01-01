// Package engine executes one run: it walks the workflow tree from the trigger
// and records every step in run_steps, which is what makes retries and replays
// resume instead of starting over.
package engine

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/polcortadellas/AREA/server/internal/node"
	"github.com/polcortadellas/AREA/server/internal/worker"
)

type Engine struct {
	// Credentials gives OAuth2 reactions the token of the workflow's owner.
	// Nil runs every reaction with empty credentials.
	Credentials node.CredentialSource
	Retry       RetryPolicy

	pool     *pgxpool.Pool
	registry *node.Registry
}

func New(pool *pgxpool.Pool, registry *node.Registry) *Engine {
	return &Engine{pool: pool, registry: registry, Retry: DefaultRetry}
}

type run struct {
	id       uuid.UUID
	userID   uuid.UUID
	owner    node.Owner
	trigger  string                       // key of the trigger node
	nodes    map[string]node.WorkflowNode // by key, the ID clients and {{ }} references use
	rowIDs   map[string]string            // key -> nodes.id, for run_steps
	children map[string][]node.Edge
	done     map[string]step // also holds the trigger under "trigger"
	recorded map[string]bool
	// From earlier attempts of this run, by key: reactions that succeeded are not
	// executed again, so a retry does not repeat their side effects.
	attempts  map[string]int
	succeeded map[string]node.Values
	nextRetry *time.Time // of the step being recorded
}

// Execute walks the tree from the trigger. Nodes it never reaches, the branch
// not taken or everything after a failed step, are recorded as SKIPPED.
// A transient reaction failure with attempts left returns *worker.RetryLater,
// one that used them all wraps worker.ErrExhausted (the run goes DEAD), and
// any other error makes the worker mark the run FAILED.
func (e *Engine) Execute(ctx context.Context, runID uuid.UUID) error {
	r := &run{id: runID, done: map[string]step{}, recorded: map[string]bool{}}
	var workflowID uuid.UUID
	var payload node.Values
	if err := e.pool.QueryRow(ctx, `
		SELECT r.workflow_id, r.trigger_payload, w.user_id,
		       CASE WHEN u.email_verified_at IS NOT NULL THEN u.email ELSE '' END
		FROM runs r JOIN workflows w ON w.id = r.workflow_id JOIN users u ON u.id = w.user_id
		WHERE r.id = $1`, runID,
	).Scan(&workflowID, &payload, &r.userID, &r.owner.VerifiedEmail); err != nil {
		return fmt.Errorf("load run: %w", err)
	}
	trigger, err := e.load(ctx, workflowID, r)
	if err != nil {
		return err
	}
	r.trigger = trigger
	if err := e.loadAttempts(ctx, r); err != nil {
		return err
	}

	var schema node.Schema
	if t, ok := e.registry.Trigger(r.nodes[trigger].Type); ok {
		schema = t.OutputSchema()
	}
	r.done["trigger"] = step{outputs: payload, schema: schema}
	runErr := e.visit(ctx, r, trigger, payload, schema)
	if errors.As(runErr, new(*worker.RetryLater)) {
		// The rest of the tree has not run yet, it is not skipped.
		return runErr
	}

	for id := range r.nodes {
		if !r.recorded[id] {
			if err := e.record(ctx, r, id, "SKIPPED", nil, nil); err != nil {
				return err
			}
		}
	}
	return runErr
}

// visit runs node id (the trigger just records the payload it was given) and then its children.
func (e *Engine) visit(ctx context.Context, r *run, id string, triggerOut node.Values, triggerSchema node.Schema) error {
	n := r.nodes[id]
	next := r.children[id]

	var out node.Values
	var schema node.Schema
	var err error
	switch n.Kind {
	case node.KindTrigger:
		out, schema = triggerOut, triggerSchema
	case node.KindCondition:
		var config node.Values
		var ok bool
		if config, err = resolve(n.Config, r.done); err == nil {
			ok, err = evaluate(config)
		}
		out = node.Values{"result": ok}
		next = nil
		for _, edge := range r.children[id] {
			if edge.Branch == fmt.Sprint(ok) {
				next = append(next, edge)
			}
		}
	case node.KindReaction:
		reaction, found := e.registry.Reaction(n.Type)
		if !found {
			err = fmt.Errorf("unknown reaction %q", n.Type)
			break
		}
		schema = reaction.OutputSchema()
		if prev, ok := r.succeeded[id]; ok {
			out = prev
			break
		}
		r.attempts[id]++
		if err := e.record(ctx, r, id, "RUNNING", nil, nil); err != nil {
			return err
		}
		var inputs node.Values
		if inputs, err = resolve(n.Config, r.done); err == nil {
			if lc, ok := reaction.(node.LoopChecker); ok {
				err = lc.CheckLoop(r.nodes[r.trigger], inputs)
			}
		}
		if err == nil {
			err = node.CheckOwner(reaction, inputs, r.owner)
		}
		if err == nil {
			var creds node.Credentials
			if creds, err = e.registry.CredentialsFor(ctx, e.Credentials, r.userID, reaction); err == nil {
				out, err = reaction.Execute(ctx, inputs, creds)
			}
		}
		retry, wait := node.Retryable(err)
		if retry && r.attempts[id] < e.Retry.MaxAttempts {
			at := time.Now().Add(e.Retry.delay(r.attempts[id], wait))
			r.nextRetry = &at
			recErr := e.record(ctx, r, id, "PENDING", nil, err)
			r.nextRetry = nil
			if recErr != nil {
				return recErr
			}
			return &worker.RetryLater{At: at, Err: fmt.Errorf("node %s, attempt %d: %w", id, r.attempts[id], err)}
		}
		if retry {
			err = fmt.Errorf("%w after %d attempts: %w", worker.ErrExhausted, r.attempts[id], err)
		}
	default:
		err = fmt.Errorf("unknown kind %q", n.Kind)
	}

	if err != nil {
		if recErr := e.record(ctx, r, id, "FAILED", nil, err); recErr != nil {
			return recErr
		}
		return fmt.Errorf("node %s: %w", id, err)
	}
	if _, again := r.succeeded[id]; !again {
		if err := e.record(ctx, r, id, "SUCCEEDED", out, nil); err != nil {
			return err
		}
	}
	r.recorded[id] = true
	r.done[id] = step{outputs: out, schema: schema}

	for _, edge := range next {
		if err := e.visit(ctx, r, edge.To, nil, nil); err != nil {
			return err
		}
	}
	return nil
}

func (e *Engine) load(ctx context.Context, workflowID uuid.UUID, r *run) (string, error) {
	rows, err := e.pool.Query(ctx,
		`SELECT id::text, key, kind, type, config FROM nodes WHERE workflow_id = $1`, workflowID)
	if err != nil {
		return "", fmt.Errorf("load nodes: %w", err)
	}
	r.nodes = map[string]node.WorkflowNode{}
	r.rowIDs = map[string]string{}
	var trigger string
	for rows.Next() {
		var n node.WorkflowNode
		var rowID string
		if err := rows.Scan(&rowID, &n.ID, &n.Kind, &n.Type, &n.Config); err != nil {
			return "", fmt.Errorf("load nodes: %w", err)
		}
		r.nodes[n.ID] = n
		r.rowIDs[n.ID] = rowID
		if n.Kind == node.KindTrigger {
			trigger = n.ID
		}
	}
	if err := rows.Err(); err != nil {
		return "", fmt.Errorf("load nodes: %w", err)
	}
	if trigger == "" {
		return "", fmt.Errorf("workflow %s has no trigger", workflowID)
	}

	rows, err = e.pool.Query(ctx,
		`SELECT f.key, t.key, coalesce(e.branch, '')
		 FROM edges e JOIN nodes f ON f.id = e.from_node_id JOIN nodes t ON t.id = e.to_node_id
		 WHERE e.workflow_id = $1`, workflowID)
	if err != nil {
		return "", fmt.Errorf("load edges: %w", err)
	}
	r.children = map[string][]node.Edge{}
	for rows.Next() {
		var edge node.Edge
		if err := rows.Scan(&edge.From, &edge.To, &edge.Branch); err != nil {
			return "", fmt.Errorf("load edges: %w", err)
		}
		r.children[edge.From] = append(r.children[edge.From], edge)
	}
	if err := rows.Err(); err != nil {
		return "", fmt.Errorf("load edges: %w", err)
	}
	return trigger, nil
}

func (e *Engine) loadAttempts(ctx context.Context, r *run) error {
	r.attempts, r.succeeded = map[string]int{}, map[string]node.Values{}
	rows, err := e.pool.Query(ctx, `
		SELECT n.key, n.kind, s.status, s.attempt, s.output
		FROM run_steps s JOIN nodes n ON n.id = s.node_id WHERE s.run_id = $1`, r.id)
	if err != nil {
		return fmt.Errorf("load steps: %w", err)
	}
	for rows.Next() {
		var key, kind, status string
		var attempt int
		var output node.Values
		if err := rows.Scan(&key, &kind, &status, &attempt, &output); err != nil {
			return fmt.Errorf("load steps: %w", err)
		}
		r.attempts[key] = attempt
		if kind == node.KindReaction && status == "SUCCEEDED" {
			r.succeeded[key] = output
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("load steps: %w", err)
	}
	return nil
}

func (e *Engine) record(ctx context.Context, r *run, nodeID, status string, out node.Values, stepErr error) error {
	var output []byte
	if out != nil {
		var err error
		if output, err = json.Marshal(out); err != nil {
			return fmt.Errorf("encode output of %s: %w", nodeID, err)
		}
	}
	var errText *string
	if stepErr != nil {
		s := stepErr.Error()
		errText = &s
	}
	// Only reactions are retried, a trigger or condition that ran counts as attempt 1.
	attempt := max(r.attempts[nodeID], 1)
	if status == "SKIPPED" {
		attempt = 0
	}
	// shortcut: no idempotency yet, F-05 replays and providers that accept a key reuse this one.
	// A reaction is written RUNNING first and finished by the second call, which keeps started_at.
	// PENDING is a reaction waiting for its next attempt at next_retry_at.
	// Each resume walks the tree again and records the trigger and conditions once more:
	// a step that succeeds again with the same output keeps the time it first finished.
	if _, err := e.pool.Exec(ctx, `
		INSERT INTO run_steps (run_id, node_id, status, attempt, idempotency_key, output, error, next_retry_at, started_at, finished_at)
		VALUES ($1, $2, $3::text, $7, $6, $4, $5, $8,
		        CASE WHEN $3::text = 'SKIPPED' THEN NULL ELSE now() END,
		        CASE WHEN $3::text IN ('RUNNING', 'SKIPPED', 'PENDING') THEN NULL ELSE now() END)
		ON CONFLICT (run_id, node_id) DO UPDATE
		SET status = EXCLUDED.status, attempt = EXCLUDED.attempt, output = EXCLUDED.output,
		    error = EXCLUDED.error, next_retry_at = EXCLUDED.next_retry_at,
		    finished_at = CASE
		        WHEN run_steps.status = 'SUCCEEDED' AND EXCLUDED.status = 'SUCCEEDED'
		         AND run_steps.output IS NOT DISTINCT FROM EXCLUDED.output
		        THEN run_steps.finished_at ELSE EXCLUDED.finished_at END`,
		r.id, r.rowIDs[nodeID], status, output, errText, r.id.String()+":"+r.rowIDs[nodeID], attempt, r.nextRetry); err != nil {
		return fmt.Errorf("record step %s: %w", nodeID, err)
	}
	r.recorded[nodeID] = true
	return nil
}
