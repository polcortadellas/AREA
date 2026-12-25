package engine_test

import (
	"context"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/polcortadellas/AREA/server/internal/connectors"
	"github.com/polcortadellas/AREA/server/internal/engine"
	"github.com/polcortadellas/AREA/server/internal/node"
)

type outbox struct{ to []string }

func (o *outbox) Send(_ context.Context, to, _, _ string) error {
	o.to = append(o.to, to)
	return nil
}

func TestEmailGoesOnlyToTheOwner(t *testing.T) {
	pool := database(t)
	ctx := t.Context()
	box := &outbox{}
	reg := node.NewRegistry()
	connectors.Register(reg, box)
	connectors.RegisterDummy(reg)

	var owner, workflow uuid.UUID
	if err := pool.QueryRow(ctx,
		`INSERT INTO users (email, password_hash, email_verified_at) VALUES ('owner@example.com', 'x', now()) RETURNING id`,
	).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx,
		`INSERT INTO workflows (user_id, name) VALUES ($1, 'mail') RETURNING id`, owner,
	).Scan(&workflow); err != nil {
		t.Fatal(err)
	}
	trigger := addNode(t, pool, workflow, node.KindTrigger, "dummy.counter", node.Values{})
	mail := addNode(t, pool, workflow, node.KindReaction, "email.send",
		node.Values{"to": "Owner@example.com", "subject": "Count", "body": "{{ trigger.count }}"})
	addEdge(t, pool, workflow, trigger, mail, "")
	e := engine.New(pool, reg)

	run := newRun(t, pool, workflow, node.Values{"count": 1})
	if err := e.Execute(ctx, run); err != nil {
		t.Fatalf("own address: %v", err)
	}
	if len(box.to) != 1 || box.to[0] != "Owner@example.com" {
		t.Fatalf("sent to %v, want the owner once", box.to)
	}

	refused := func(why string) {
		t.Helper()
		run := newRun(t, pool, workflow, node.Values{"count": 2})
		if err := e.Execute(ctx, run); err == nil {
			t.Fatalf("%s: want the step to fail", why)
		}
		var status, msg string
		if err := pool.QueryRow(ctx,
			`SELECT status, coalesce(error, '') FROM run_steps WHERE run_id = $1 AND node_id = $2`, run, mail,
		).Scan(&status, &msg); err != nil {
			t.Fatal(err)
		}
		if status != "FAILED" || !strings.Contains(msg, "your own verified e-mail address") {
			t.Errorf("%s: step %s %q, want FAILED with a clear message", why, status, msg)
		}
		if len(box.to) != 1 {
			t.Errorf("%s: sent to %v, want nothing more", why, box.to)
		}
	}

	if _, err := pool.Exec(ctx, `UPDATE nodes SET config = jsonb_set(config, '{to}', '"eve@example.com"') WHERE id = $1`, mail); err != nil {
		t.Fatal(err)
	}
	refused("other address")

	if _, err := pool.Exec(ctx, `UPDATE nodes SET config = jsonb_set(config, '{to}', '"owner@example.com"') WHERE id = $1`, mail); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE users SET email_verified_at = NULL WHERE id = $1`, owner); err != nil {
		t.Fatal(err)
	}
	refused("unverified owner")
}
