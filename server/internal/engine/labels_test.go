package engine_test

import (
	"testing"

	"github.com/google/uuid"

	"github.com/polcortadellas/AREA/server/internal/connectors"
	"github.com/polcortadellas/AREA/server/internal/engine"
	"github.com/polcortadellas/AREA/server/internal/node"
)

// M-31 "done when": an issue labelled bug goes on, one without it stops.
// new issue -> labels contains "bug" ? true: notify : false: ignore
func TestIssueLabelledBugGoesOn(t *testing.T) {
	pool := database(t)
	ctx := t.Context()
	reg := node.NewRegistry()
	connectors.Register(reg, nil)
	connectors.RegisterDummy(reg)

	var owner, workflow uuid.UUID
	if err := pool.QueryRow(ctx,
		`INSERT INTO users (email, password_hash) VALUES ('labels@example.com', 'x') RETURNING id`,
	).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx,
		`INSERT INTO workflows (user_id, name) VALUES ($1, 'bugs') RETURNING id`, owner,
	).Scan(&workflow); err != nil {
		t.Fatal(err)
	}
	add := func(kind, typ string, config node.Values) string {
		var id string
		if err := pool.QueryRow(ctx,
			// key = id, as in engine_test.go
			`WITH n AS (SELECT gen_random_uuid() AS id)
			 INSERT INTO nodes (id, workflow_id, key, kind, type, config) SELECT id, $1, id::text, $2, $3, $4 FROM n RETURNING id::text`,
			workflow, kind, typ, config,
		).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	link := func(from, to, branch string) {
		var b *string
		if branch != "" {
			b = &branch
		}
		if _, err := pool.Exec(ctx,
			`INSERT INTO edges (workflow_id, from_node_id, to_node_id, branch) VALUES ($1, $2, $3, $4)`,
			workflow, from, to, b); err != nil {
			t.Fatal(err)
		}
	}
	trigger := add(node.KindTrigger, "github.new_issue", node.Values{"repo": "o/r"})
	cond := add(node.KindCondition, "compare", node.Values{"left": "{{ trigger.labels }}", "op": "contains", "right": "bug"})
	notify := add(node.KindReaction, "dummy.echo", node.Values{"message": "bug: {{ trigger.title }}"})
	ignore := add(node.KindReaction, "dummy.echo", node.Values{"message": "ignored"})
	link(trigger, cond, "")
	link(cond, notify, "true")
	link(cond, ignore, "false")

	issue := func(labels string) node.Values {
		return node.Values{"repo": "o/r", "number": 1, "title": "Crash", "body": "", "author": "bob", "url": "u", "labels": labels}
	}
	cases := map[string]struct {
		labels       string
		notify, skip string
		message      string
	}{
		"labelled bug": {"ui,bug", notify, ignore, "bug: Crash"},
		"no bug label": {"docs", ignore, notify, "ignored"},
		"no labels":    {"", ignore, notify, "ignored"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			run := newRun(t, pool, workflow, issue(tc.labels))
			if err := engine.New(pool, reg).Execute(ctx, run); err != nil {
				t.Fatal(err)
			}
			got := steps(t, pool, run)
			if got[tc.notify] != (stepRow{"SUCCEEDED", tc.message}) || got[tc.skip].status != "SKIPPED" {
				t.Errorf("steps = %+v", got)
			}
		})
	}
}
