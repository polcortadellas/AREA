package engine_test

import (
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/polcortadellas/AREA/server/internal/connectors/github"
	"github.com/polcortadellas/AREA/server/internal/engine"
	"github.com/polcortadellas/AREA/server/internal/node"
)

// F-07e: a reference that only resolves to the watched repository at run time
// fails the step before GitHub is called.
func TestCreateIssueLoopAtRunTime(t *testing.T) {
	pool := database(t)
	ctx := t.Context()
	reg := node.NewRegistry()
	reg.RegisterService(github.Service)
	reg.RegisterTrigger(github.NewIssue{})
	reg.RegisterReaction(github.CreateIssue{Transport: roundTrip(func(*http.Request) (*http.Response, error) {
		t.Error("GitHub was called")
		return nil, errors.New("no network in tests")
	})})

	var owner, workflow uuid.UUID
	if err := pool.QueryRow(ctx,
		`INSERT INTO users (email, password_hash) VALUES ('loop@example.com', 'x') RETURNING id`,
	).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx,
		`INSERT INTO workflows (user_id, name) VALUES ($1, 'loop') RETURNING id`, owner,
	).Scan(&workflow); err != nil {
		t.Fatal(err)
	}
	add := func(kind, typ string, config node.Values) string {
		var id string
		if err := pool.QueryRow(ctx,
			`WITH n AS (SELECT gen_random_uuid() AS id)
			 INSERT INTO nodes (id, workflow_id, key, kind, type, config) SELECT id, $1, id::text, $2, $3, $4 FROM n RETURNING id::text`,
			workflow, kind, typ, config,
		).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	trigger := add(node.KindTrigger, "github.new_issue", node.Values{"repo": "o/r"})
	create := add(node.KindReaction, "github.create_issue", node.Values{"repo": "{{ trigger.author }}/r", "title": "copy"})
	if _, err := pool.Exec(ctx,
		`INSERT INTO edges (workflow_id, from_node_id, to_node_id) VALUES ($1, $2, $3)`, workflow, trigger, create); err != nil {
		t.Fatal(err)
	}

	run := newRun(t, pool, workflow, node.Values{"repo": "o/r", "number": 1, "title": "t", "body": "", "author": "o", "url": "u", "labels": ""})
	err := engine.New(pool, reg).Execute(ctx, run)
	if err == nil || !strings.Contains(err.Error(), "the new_issue trigger watches") {
		t.Fatalf("err = %v, want the loop error", err)
	}
	if got := steps(t, pool, run)[create].status; got != "FAILED" {
		t.Errorf("create_issue step is %s, want FAILED", got)
	}
}

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
