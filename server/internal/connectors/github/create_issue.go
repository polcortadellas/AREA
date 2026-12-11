package github

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// GitHub's limit for an issue title, in characters.
const maxTitle = 256

type CreateIssue struct {
	Transport http.RoundTripper
}

func (CreateIssue) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "create_issue",
		Description: "Opens an issue in a repository.",
	}
}

func (CreateIssue) InputSchema() node.Schema {
	return node.Schema{
		{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name. It cannot be the one a new_issue trigger of the same workflow watches."},
		{Key: "title", Type: node.TypeString, Required: true, Description: "Issue title. Cut at 256 characters."},
		{Key: "body", Type: node.TypeString, Description: "Issue text, Markdown allowed. Cut at 65536 characters."},
		{Key: "labels", Type: node.TypeString, Description: "Labels, comma-separated, e.g. bug,urgent."},
	}
}

func (CreateIssue) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "number", Type: node.TypeNumber, Required: true, Description: "Number of the new issue."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the new issue."},
	}
}

// References are only checked once they are resolved, in Execute.
func (c CreateIssue) ValidateConfig(config node.Values) error {
	if err := c.InputSchema().Validate(config); err != nil {
		return err
	}
	if repo, ok := config["repo"].(string); ok && !strings.Contains(repo, "{{") {
		return checkRepo(repo)
	}
	return nil
}

// CheckLoop refuses to create issues in the repository a github.new_issue
// trigger watches: each new issue would start the workflow again.
func (CreateIssue) CheckLoop(trigger node.WorkflowNode, inputs node.Values) error {
	if trigger.Type != (NewIssue{}).Metadata().ID() {
		return nil
	}
	watched, _ := trigger.Config["repo"].(string)
	repo, _ := inputs["repo"].(string)
	repo = strings.TrimSpace(repo)

	loop := strings.EqualFold(repo, watched)
	if m := node.RefRe.FindStringSubmatch(repo); m != nil && m[0] == repo {
		loop = loop || (m[1] == "trigger" || m[1] == trigger.ID) && m[2] == "repo"
	}
	if loop {
		return fmt.Errorf("%w: repo is %s, the repository the new_issue trigger watches, so every issue created would start this workflow again", node.ErrInvalidConfig, watched)
	}
	return nil
}

func (c CreateIssue) Execute(ctx context.Context, inputs node.Values, creds node.Credentials) (node.Values, error) {
	repo, _ := inputs["repo"].(string)
	if err := checkRepo(repo); err != nil {
		return nil, err
	}
	title, _ := inputs["title"].(string)
	title = strings.TrimSpace(title)
	if title == "" {
		return nil, fmt.Errorf("%w: title is empty", node.ErrInvalidConfig)
	}
	if r := []rune(title); len(r) > maxTitle {
		title = string(r[:maxTitle-1]) + "…"
	}
	body, _ := inputs["body"].(string)
	if r := []rune(body); len(r) > maxComment {
		body = string(r[:maxComment-1]) + "…"
	}
	payload := map[string]any{"title": title, "body": body}
	if labels := splitLabels(inputs["labels"]); len(labels) > 0 {
		payload["labels"] = labels
	}

	var issue struct {
		Number  int    `json:"number"`
		HTMLURL string `json:"html_url"`
	}
	if err := call(ctx, c.Transport, creds.AccessToken, http.MethodPost, "/repos/"+repo+"/issues", payload, &issue); err != nil {
		return nil, err
	}
	return node.Values{"number": float64(issue.Number), "url": issue.HTMLURL}, nil
}

func splitLabels(v any) []string {
	s, _ := v.(string)
	var labels []string
	for l := range strings.SplitSeq(s, ",") {
		if l = strings.TrimSpace(l); l != "" {
			labels = append(labels, l)
		}
	}
	return labels
}
