package node

type Owner struct {
	// VerifiedEmail is empty until the user has verified their address.
	VerifiedEmail string
}

// OwnerChecker is implemented by reactions whose config depends on who owns
// the workflow. The check runs when the workflow is saved and before each run.
type OwnerChecker interface {
	CheckOwner(config Values, owner Owner) error
}

func CheckOwner(n Node, config Values, owner Owner) error {
	if c, ok := n.(OwnerChecker); ok {
		return c.CheckOwner(config, owner)
	}
	return nil
}

func (r *Registry) CheckWorkflowOwner(w Workflow, owner Owner) error {
	var problems []Problem
	for _, n := range w.Nodes {
		reaction, ok := r.Reaction(n.Type)
		if n.Kind != KindReaction || !ok {
			continue
		}
		if err := CheckOwner(reaction, n.Config, owner); err != nil {
			problems = append(problems, Problem{Node: n.ID, Message: err.Error()})
		}
	}
	if len(problems) == 0 {
		return nil
	}
	return &InvalidWorkflowError{Problems: problems}
}
