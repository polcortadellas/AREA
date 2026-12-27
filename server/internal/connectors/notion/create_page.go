package notion

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/polcortadellas/AREA/server/internal/node"
)

type CreatePage struct {
	Transport http.RoundTripper
}

func (CreatePage) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "create_page",
		Description: "Adds a page to a Notion database.",
	}
}

func (CreatePage) InputSchema() node.Schema {
	return node.Schema{
		{Key: "database", Type: node.TypeString, Required: true, Description: "Database link (Share > Copy link) or ID. Share it with the AREA integration first."},
		{Key: "title", Type: node.TypeString, Required: true, Description: "Page title, e.g. {{ trigger.title }}."},
		{Key: "text", Type: node.TypeString, Description: "Text of the page. Each line becomes a paragraph. Cut at 100 paragraphs."},
	}
}

func (CreatePage) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "page_id", Type: node.TypeString, Required: true, Description: "Notion ID of the new page."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the new page."},
	}
}

func (c CreatePage) ValidateConfig(config node.Values) error {
	if err := c.InputSchema().Validate(config); err != nil {
		return err
	}
	return validateDatabase(config)
}

func (c CreatePage) Execute(ctx context.Context, inputs node.Values, creds node.Credentials) (node.Values, error) {
	raw, _ := inputs["database"].(string)
	id, err := parseID(raw)
	if err != nil {
		return nil, err
	}
	title, _ := inputs["title"].(string)
	title = strings.TrimSpace(strings.ReplaceAll(title, "\n", " "))
	if title == "" {
		return nil, fmt.Errorf("%w: title is empty", node.ErrInvalidConfig)
	}
	text, _ := inputs["text"].(string)

	// The title column can have any name, so it is looked up first.
	var db struct {
		Properties map[string]struct {
			Type string `json:"type"`
		} `json:"properties"`
	}
	if err := call(ctx, c.Transport, creds.AccessToken, http.MethodGet, "/databases/"+id, nil, &db); err != nil {
		return nil, err
	}
	column := ""
	for name, p := range db.Properties {
		if p.Type == "title" {
			column = name
		}
	}
	if column == "" {
		return nil, errors.New("notion: the database has no title column")
	}

	var children []map[string]any
	for line := range strings.SplitSeq(text, "\n") {
		if line = strings.TrimRight(line, "\r"); strings.TrimSpace(line) == "" {
			continue
		}
		children = append(children, map[string]any{
			"object": "block", "type": "paragraph",
			"paragraph": map[string]any{"rich_text": textItems(line)},
		})
	}
	// Notion accepts at most 100 blocks in one request.
	children = children[:min(len(children), 100)]

	body := map[string]any{
		"parent":     map[string]string{"database_id": id},
		"properties": map[string]any{column: map[string]any{"title": textItems(title)}},
	}
	if len(children) > 0 {
		body["children"] = children
	}
	var out struct {
		ID  string `json:"id"`
		URL string `json:"url"`
	}
	if err := call(ctx, c.Transport, creds.AccessToken, http.MethodPost, "/pages", body, &out); err != nil {
		return nil, err
	}
	return node.Values{"page_id": out.ID, "url": out.URL}, nil
}
