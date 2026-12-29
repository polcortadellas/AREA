package github

import (
	"context"
	"fmt"
	"net/http"
	"strings"

	"github.com/polcortadellas/AREA/server/internal/node"
)

const (
	// Below the 2000 characters of a Discord message, so a heading still fits.
	maxSummary = 1900
	// shortcut: reads the newest 1000 open issues and pull requests, use GitHub's search API if a repository has more.
	summaryPages = 10
	perPage      = 100
)

type OpenIssuesSummary struct {
	Transport http.RoundTripper
}

func (OpenIssuesSummary) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "open_issues_summary",
		Description: "Lists the open issues of a repository as text, to send it in a later step.",
	}
}

func (OpenIssuesSummary) InputSchema() node.Schema {
	return node.Schema{
		{Key: "repo", Type: node.TypeString, Required: true, Description: "Repository, as owner/name."},
	}
}

func (OpenIssuesSummary) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "count", Type: node.TypeNumber, Required: true, Description: "Number of open issues, without pull requests."},
		{Key: "summary", Type: node.TypeString, Required: true, Description: "The count and one line per issue, newest first, with its title and link. At most 1900 characters: the issues that do not fit are counted at the end."},
	}
}

// References are only checked once they are resolved, in Execute.
func (o OpenIssuesSummary) ValidateConfig(config node.Values) error {
	if err := o.InputSchema().Validate(config); err != nil {
		return err
	}
	if repo, ok := config["repo"].(string); ok && !strings.Contains(repo, "{{") {
		return checkRepo(repo)
	}
	return nil
}

func (o OpenIssuesSummary) Execute(ctx context.Context, inputs node.Values, creds node.Credentials) (node.Values, error) {
	repo, _ := inputs["repo"].(string)
	if err := checkRepo(repo); err != nil {
		return nil, err
	}
	var open []issue
	for page := 1; page <= summaryPages; page++ {
		var batch []issue
		path := fmt.Sprintf("/repos/%s/issues?state=open&sort=created&direction=desc&per_page=%d&page=%d", repo, perPage, page)
		if err := call(ctx, o.Transport, creds.AccessToken, http.MethodGet, path, nil, &batch); err != nil {
			return nil, err
		}
		for _, is := range batch {
			if is.PullRequest == nil {
				open = append(open, is)
			}
		}
		if len(batch) < perPage {
			break
		}
	}
	return node.Values{"count": float64(len(open)), "summary": summarize(repo, open)}, nil
}

// summarize cuts between two issues, never in the middle of a link.
func summarize(repo string, open []issue) string {
	if len(open) == 0 {
		return "No open issues in " + repo + "."
	}
	text := fmt.Sprintf("%d open issues in %s:", len(open), repo)
	if len(open) == 1 {
		text = fmt.Sprintf("1 open issue in %s:", repo)
	}
	// Room for the last line, "…and 1000 more."
	left := maxSummary - len([]rune(text)) - 20
	for i, is := range open {
		line := fmt.Sprintf("\n#%d %s - %s", is.Number, is.Title, is.HTMLURL)
		if left -= len([]rune(line)); left < 0 {
			return text + fmt.Sprintf("\n…and %d more.", len(open)-i)
		}
		text += line
	}
	return text
}
