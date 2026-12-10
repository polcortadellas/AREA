package github

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"slices"
	"strconv"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// IssueAssigned, ReviewRequested and PRMerged all read the repository's issue
// events. The cursor is the ID of the newest event seen, and the first poll
// only records it.

type issueEvent struct {
	ID    int64  `json:"id"`
	Event string `json:"event"`
	Actor struct {
		Login string `json:"login"`
	} `json:"actor"`
	Assignee *struct {
		Login string `json:"login"`
	} `json:"assignee"`
	RequestedReviewer *struct {
		Login string `json:"login"`
	} `json:"requested_reviewer"`
	RequestedTeam *struct {
		Name string `json:"name"`
	} `json:"requested_team"`
	Issue struct {
		Number      int       `json:"number"`
		Title       string    `json:"title"`
		HTMLURL     string    `json:"html_url"`
		PullRequest *struct{} `json:"pull_request"`
	} `json:"issue"`
}

// toOutputs turns an event of the wanted kind into a node's outputs; ok is
// false for every other event.
type toOutputs func(ctx context.Context, repo, token string, e issueEvent) (out node.Values, ok bool, err error)

func pollIssueEvents(ctx context.Context, transport http.RoundTripper, name string, config node.Values, cursor string, creds node.Credentials, convert toOutputs) ([]node.Event, string, error) {
	repo, _ := config["repo"].(string)
	if err := checkRepo(repo); err != nil {
		return nil, "", err
	}
	var last int64
	if cursor != "" {
		var err error
		if last, err = strconv.ParseInt(cursor, 10, 64); err != nil {
			return nil, "", fmt.Errorf("github.%s: invalid cursor %q: %w", name, cursor, err)
		}
	}

	// GitHub does not document the order, so the events are sorted by ID here.
	// More than 100 events between two polls would lose the oldest ones.
	var list []issueEvent
	if err := call(ctx, transport, creds.AccessToken, http.MethodGet, "/repos/"+repo+"/issues/events?per_page=100", nil, &list); err != nil {
		return nil, "", err
	}
	slices.SortFunc(list, func(a, b issueEvent) int { return cmp.Compare(a.ID, b.ID) })

	newest := last
	var events []node.Event
	for _, e := range list {
		if e.ID <= last {
			continue
		}
		newest = max(newest, e.ID)
		if cursor == "" {
			continue
		}
		out, ok, err := convert(ctx, repo, creds.AccessToken, e)
		if err != nil {
			return nil, "", err
		}
		if ok {
			events = append(events, node.Event{ID: strconv.FormatInt(e.ID, 10), Outputs: out})
		}
	}
	return events, strconv.FormatInt(newest, 10), nil
}

var repoInput = node.Schema{
	{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name."},
}

func validateRepo(config node.Values) error {
	if err := repoInput.Validate(config); err != nil {
		return err
	}
	repo, _ := config["repo"].(string)
	return checkRepo(repo)
}

type IssueAssigned struct {
	node.NoWebhook
	Transport http.RoundTripper
}

func (IssueAssigned) Metadata() node.Metadata {
	return node.Metadata{Service: Service.Name, Name: "issue_assigned", Description: "Someone is assigned to an issue."}
}

func (IssueAssigned) InputSchema() node.Schema                { return repoInput }
func (IssueAssigned) ValidateConfig(config node.Values) error { return validateRepo(config) }

func (IssueAssigned) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name."},
		{Key: "number", Type: node.TypeNumber, Required: true, Description: "Issue number."},
		{Key: "title", Type: node.TypeString, Required: true, Description: "Issue title."},
		{Key: "assignee", Type: node.TypeString, Required: true, Description: "Username of the person assigned."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the issue."},
	}
}

func (a IssueAssigned) Poll(ctx context.Context, config node.Values, cursor string, creds node.Credentials) ([]node.Event, string, error) {
	return pollIssueEvents(ctx, a.Transport, "issue_assigned", config, cursor, creds,
		func(_ context.Context, repo, _ string, e issueEvent) (node.Values, bool, error) {
			// Pull requests can be assigned too; this trigger is only for issues.
			if e.Event != "assigned" || e.Assignee == nil || e.Issue.PullRequest != nil {
				return nil, false, nil
			}
			return node.Values{
				"repo": repo, "number": float64(e.Issue.Number), "title": e.Issue.Title,
				"assignee": e.Assignee.Login, "url": e.Issue.HTMLURL,
			}, true, nil
		})
}

type ReviewRequested struct {
	node.NoWebhook
	Transport http.RoundTripper
}

func (ReviewRequested) Metadata() node.Metadata {
	return node.Metadata{Service: Service.Name, Name: "review_requested", Description: "A review is requested on a pull request."}
}

func (ReviewRequested) InputSchema() node.Schema                { return repoInput }
func (ReviewRequested) ValidateConfig(config node.Values) error { return validateRepo(config) }

func (ReviewRequested) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name."},
		{Key: "number", Type: node.TypeNumber, Required: true, Description: "Pull request number."},
		{Key: "title", Type: node.TypeString, Required: true, Description: "Pull request title."},
		{Key: "reviewer", Type: node.TypeString, Required: true, Description: "Username (or team name) asked to review."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the pull request."},
	}
}

func (r ReviewRequested) Poll(ctx context.Context, config node.Values, cursor string, creds node.Credentials) ([]node.Event, string, error) {
	return pollIssueEvents(ctx, r.Transport, "review_requested", config, cursor, creds,
		func(_ context.Context, repo, _ string, e issueEvent) (node.Values, bool, error) {
			if e.Event != "review_requested" {
				return nil, false, nil
			}
			var reviewer string
			switch {
			case e.RequestedReviewer != nil:
				reviewer = e.RequestedReviewer.Login
			case e.RequestedTeam != nil:
				reviewer = e.RequestedTeam.Name
			default:
				return nil, false, nil
			}
			return node.Values{
				"repo": repo, "number": float64(e.Issue.Number), "title": e.Issue.Title,
				"reviewer": reviewer, "url": e.Issue.HTMLURL,
			}, true, nil
		})
}

type PRMerged struct {
	node.NoWebhook
	Transport http.RoundTripper
}

func (PRMerged) Metadata() node.Metadata {
	return node.Metadata{Service: Service.Name, Name: "pr_merged", Description: "A pull request is merged."}
}

func (PRMerged) InputSchema() node.Schema                { return repoInput }
func (PRMerged) ValidateConfig(config node.Values) error { return validateRepo(config) }

func (PRMerged) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name."},
		{Key: "number", Type: node.TypeNumber, Required: true, Description: "Pull request number."},
		{Key: "title", Type: node.TypeString, Required: true, Description: "Pull request title."},
		{Key: "merged_by", Type: node.TypeString, Required: true, Description: "Username of who merged it."},
		{Key: "base", Type: node.TypeString, Required: true, Description: "Branch it was merged into, e.g. dev."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the pull request."},
	}
}

func (m PRMerged) Poll(ctx context.Context, config node.Values, cursor string, creds node.Credentials) ([]node.Event, string, error) {
	return pollIssueEvents(ctx, m.Transport, "pr_merged", config, cursor, creds,
		func(ctx context.Context, repo, token string, e issueEvent) (node.Values, bool, error) {
			if e.Event != "merged" {
				return nil, false, nil
			}
			// The event does not carry the base branch, the pull request does.
			var pr pullRequest
			if err := call(ctx, m.Transport, token, http.MethodGet, "/repos/"+repo+"/pulls/"+strconv.Itoa(e.Issue.Number), nil, &pr); err != nil {
				return nil, false, err
			}
			return node.Values{
				"repo": repo, "number": float64(e.Issue.Number), "title": e.Issue.Title,
				"merged_by": e.Actor.Login, "base": pr.Base.Ref, "url": e.Issue.HTMLURL,
			}, true, nil
		})
}
