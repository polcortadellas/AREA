package github

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// A run that is still going does not hold the cursor back for longer than this.
const maxRunAge = 24 * time.Hour

// CIFailed fires once per workflow run that ends with conclusion "failure".
// The cursor is a run ID: every run up to it has been handled. Run IDs are
// given when a run starts, so a long run can fail after a newer one; the
// cursor therefore stops just before the oldest run that has not finished.
// A re-run keeps its run ID, so it never fires again.
type CIFailed struct {
	node.NoWebhook
	Transport http.RoundTripper
	// Now is used by tests; nil means time.Now.
	Now func() time.Time
}

func (CIFailed) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "ci_failed",
		Description: "A GitHub Actions workflow run fails in a repository.",
	}
}

func (CIFailed) InputSchema() node.Schema {
	return node.Schema{
		{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name."},
		{Key: "branch", Type: node.TypeString, Description: "Only runs on this branch. Empty means every branch."},
		{Key: "workflow", Type: node.TypeString, Description: "Only this workflow, by name. Empty means every workflow."},
	}
}

func (CIFailed) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name."},
		{Key: "workflow", Type: node.TypeString, Required: true, Description: "Name of the workflow that failed."},
		{Key: "branch", Type: node.TypeString, Required: true, Description: "Branch the run was on."},
		{Key: "commit", Type: node.TypeString, Required: true, Description: "SHA of the commit that was tested."},
		{Key: "actor", Type: node.TypeString, Required: true, Description: "Username of who started the run."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the run."},
	}
}

func (c CIFailed) ValidateConfig(config node.Values) error {
	if err := c.InputSchema().Validate(config); err != nil {
		return err
	}
	repo, _ := config["repo"].(string)
	return checkRepo(repo)
}

type workflowRun struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	HeadBranch string    `json:"head_branch"`
	HeadSHA    string    `json:"head_sha"`
	HTMLURL    string    `json:"html_url"`
	Status     string    `json:"status"`
	Conclusion string    `json:"conclusion"`
	CreatedAt  time.Time `json:"created_at"`
	Actor      struct {
		Login string `json:"login"`
	} `json:"actor"`
}

func (c CIFailed) Poll(ctx context.Context, config node.Values, cursor string, creds node.Credentials) ([]node.Event, string, error) {
	repo, _ := config["repo"].(string)
	if err := checkRepo(repo); err != nil {
		return nil, "", err
	}
	branch, _ := config["branch"].(string)
	workflow, _ := config["workflow"].(string)
	var last int64
	if cursor != "" {
		var err error
		if last, err = strconv.ParseInt(cursor, 10, 64); err != nil {
			return nil, "", fmt.Errorf("github.ci_failed: invalid cursor %q: %w", cursor, err)
		}
	}

	// Newest first. More than 100 runs between two polls would lose the oldest ones.
	path := "/repos/" + repo + "/actions/runs?per_page=100"
	if branch != "" {
		path += "&branch=" + url.QueryEscape(branch)
	}
	var page struct {
		Runs []workflowRun `json:"workflow_runs"`
	}
	if err := call(ctx, c.Transport, creds.AccessToken, http.MethodGet, path, nil, &page); err != nil {
		return nil, "", err
	}

	now := time.Now
	if c.Now != nil {
		now = c.Now
	}
	upTo := last
	for _, run := range page.Runs {
		upTo = max(upTo, run.ID)
	}
	for _, run := range page.Runs {
		if run.ID > last && run.Status != "completed" && now().Sub(run.CreatedAt) < maxRunAge {
			upTo = min(upTo, run.ID-1)
		}
	}
	if cursor == "" {
		return nil, strconv.FormatInt(upTo, 10), nil
	}

	var events []node.Event
	for i := len(page.Runs) - 1; i >= 0; i-- {
		run := page.Runs[i]
		if run.ID <= last || run.ID > upTo || run.Conclusion != "failure" {
			continue
		}
		if workflow != "" && run.Name != workflow {
			continue
		}
		events = append(events, node.Event{
			ID: strconv.FormatInt(run.ID, 10),
			Outputs: node.Values{
				"repo":     repo,
				"workflow": run.Name,
				"branch":   run.HeadBranch,
				"commit":   run.HeadSHA,
				"actor":    run.Actor.Login,
				"url":      run.HTMLURL,
			},
		})
	}
	return events, strconv.FormatInt(upTo, 10), nil
}
