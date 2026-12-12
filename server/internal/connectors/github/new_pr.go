package github

import (
	"context"
	"fmt"
	"net/http"
	"strconv"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// NewPR fires once per pull request opened in a repository. Like NewIssue,
// the cursor is the newest number seen and the first poll only records it.
type NewPR struct {
	node.NoWebhook
	Transport http.RoundTripper
}

func (NewPR) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "new_pr",
		Description: "A new pull request is opened in a repository.",
	}
}

func (NewPR) InputSchema() node.Schema {
	return node.Schema{
		{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name."},
	}
}

func (NewPR) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name."},
		{Key: "number", Type: node.TypeNumber, Required: true, Description: "Pull request number."},
		{Key: "title", Type: node.TypeString, Required: true, Description: "Pull request title."},
		{Key: "author", Type: node.TypeString, Required: true, Description: "Username of the author."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the pull request."},
		{Key: "base", Type: node.TypeString, Required: true, Description: "Branch it wants to merge into, e.g. dev."},
		{Key: "head", Type: node.TypeString, Required: true, Description: "Branch it comes from."},
	}
}

func (p NewPR) ValidateConfig(config node.Values) error {
	if err := p.InputSchema().Validate(config); err != nil {
		return err
	}
	repo, _ := config["repo"].(string)
	return checkRepo(repo)
}

type pullRequest struct {
	ID      int64  `json:"id"`
	Number  int    `json:"number"`
	Title   string `json:"title"`
	HTMLURL string `json:"html_url"`
	User    struct {
		Login string `json:"login"`
	} `json:"user"`
	Base struct {
		Ref string `json:"ref"`
	} `json:"base"`
	Head struct {
		Ref string `json:"ref"`
	} `json:"head"`
}

func (p NewPR) Poll(ctx context.Context, config node.Values, cursor string, creds node.Credentials) ([]node.Event, string, error) {
	repo, _ := config["repo"].(string)
	if err := checkRepo(repo); err != nil {
		return nil, "", err
	}
	last := 0
	if cursor != "" {
		var err error
		if last, err = strconv.Atoi(cursor); err != nil {
			return nil, "", fmt.Errorf("github.new_pr: invalid cursor %q: %w", cursor, err)
		}
	}

	// Newest first. More than 50 pull requests between two polls would lose the oldest ones.
	var pulls []pullRequest
	path := "/repos/" + repo + "/pulls?state=all&sort=created&direction=desc&per_page=50"
	if err := call(ctx, p.Transport, creds.AccessToken, http.MethodGet, path, nil, &pulls); err != nil {
		return nil, "", err
	}

	newest := last
	var events []node.Event
	for i := len(pulls) - 1; i >= 0; i-- {
		pr := pulls[i]
		if pr.Number <= last {
			continue
		}
		newest = max(newest, pr.Number)
		if cursor == "" {
			continue
		}
		events = append(events, node.Event{
			ID: strconv.FormatInt(pr.ID, 10),
			Outputs: node.Values{
				"repo":   repo,
				"number": float64(pr.Number),
				"title":  pr.Title,
				"author": pr.User.Login,
				"url":    pr.HTMLURL,
				"base":   pr.Base.Ref,
				"head":   pr.Head.Ref,
			},
		})
	}
	return events, strconv.Itoa(newest), nil
}
