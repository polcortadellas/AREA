package node_test

import (
	"errors"
	"testing"

	"github.com/polcortadellas/AREA/server/internal/node"
)

func sendTo(to string) node.Workflow {
	return node.Workflow{
		Nodes: []node.WorkflowNode{trig(), {ID: "mail", Kind: node.KindReaction, Type: "email.send",
			Config: node.Values{"to": to, "subject": "Hi", "body": "{{ t.count }}"}}},
		Edges: []node.Edge{{From: "t", To: "mail"}},
	}
}

func TestCheckWorkflowOwner(t *testing.T) {
	r := registry()
	owner := node.Owner{VerifiedEmail: "alice@example.com"}

	if err := r.CheckWorkflowOwner(sendTo("alice@example.com"), owner); err != nil {
		t.Fatalf("own address: %v", err)
	}
	if err := r.CheckWorkflowOwner(branched(), node.Owner{}); err != nil {
		t.Fatalf("no reaction checks its owner: %v", err)
	}

	err := r.CheckWorkflowOwner(sendTo("bob@example.com"), owner)
	var invalid *node.InvalidWorkflowError
	if !errors.As(err, &invalid) || len(invalid.Problems) != 1 || invalid.Problems[0].Node != "mail" {
		t.Fatalf("got %v, want one problem on node mail", err)
	}
}
