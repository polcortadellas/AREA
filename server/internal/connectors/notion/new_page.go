package notion

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// NewPage fires once per page added to a database. Notion rounds created_time
// down to the minute, so the cursor keeps the newest created time and the IDs
// of the pages already seen at that minute. The first poll only records them.
type NewPage struct {
	node.NoWebhook
	Transport http.RoundTripper
}

func (NewPage) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "new_page",
		Description: "A page is added to a Notion database.",
	}
}

func (NewPage) InputSchema() node.Schema {
	return node.Schema{
		{Key: "database", Type: node.TypeString, Required: true, Description: "Database link (Share > Copy link) or ID. Share it with the AREA integration first."},
	}
}

func (NewPage) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "title", Type: node.TypeString, Required: true, Description: "Page title."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the page."},
		{Key: "page_id", Type: node.TypeString, Required: true, Description: "Notion ID of the page."},
		{Key: "created_time", Type: node.TypeString, Required: true, Description: "When the page was created (RFC 3339, to the minute)."},
		{Key: "author", Type: node.TypeString, Required: true, Description: "Name of the person who created it."},
	}
}

func (n NewPage) ValidateConfig(config node.Values) error {
	if err := n.InputSchema().Validate(config); err != nil {
		return err
	}
	return validateDatabase(config)
}

type cursor struct {
	at   time.Time
	seen []string
}

func parseCursor(s string) (cursor, error) {
	at, ids, _ := strings.Cut(s, " ")
	t, err := time.Parse(time.RFC3339, at)
	if err != nil {
		return cursor{}, fmt.Errorf("notion.new_page: invalid cursor %q: %w", s, err)
	}
	c := cursor{at: t}
	if ids != "" {
		c.seen = strings.Split(ids, ",")
	}
	return c, nil
}

func (c cursor) String() string {
	return c.at.UTC().Format(time.RFC3339) + " " + strings.Join(c.seen, ",")
}

type page struct {
	ID          string    `json:"id"`
	URL         string    `json:"url"`
	CreatedTime time.Time `json:"created_time"`
	CreatedBy   struct {
		ID string `json:"id"`
	} `json:"created_by"`
	Properties map[string]struct {
		Type  string   `json:"type"`
		Title richText `json:"title"`
	} `json:"properties"`
}

func (p page) title() string {
	for _, prop := range p.Properties {
		if prop.Type == "title" {
			return prop.Title.String()
		}
	}
	return ""
}

func (n NewPage) Poll(ctx context.Context, config node.Values, raw string, creds node.Credentials) ([]node.Event, string, error) {
	db, _ := config["database"].(string)
	id, err := parseID(db)
	if err != nil {
		return nil, "", err
	}

	// Newest first. More than 50 pages between two polls would lose the oldest ones.
	query := map[string]any{
		"sorts":     []map[string]string{{"timestamp": "created_time", "direction": "descending"}},
		"page_size": 50,
	}
	var res struct {
		Results []page `json:"results"`
	}
	if err := call(ctx, n.Transport, creds.AccessToken, http.MethodPost, "/databases/"+id+"/query", query, &res); err != nil {
		return nil, "", err
	}

	if raw == "" {
		c := cursor{at: time.Now().UTC().Truncate(time.Minute)}
		if len(res.Results) > 0 {
			c.at = res.Results[0].CreatedTime
		}
		for _, p := range res.Results {
			if p.CreatedTime.Equal(c.at) {
				c.seen = append(c.seen, p.ID)
			}
		}
		return nil, c.String(), nil
	}
	c, err := parseCursor(raw)
	if err != nil {
		return nil, "", err
	}

	authors := map[string]string{}
	var events []node.Event
	next := cursor{at: c.at, seen: slices.Clone(c.seen)}
	for i := len(res.Results) - 1; i >= 0; i-- {
		p := res.Results[i]
		if p.CreatedTime.Before(c.at) || (p.CreatedTime.Equal(c.at) && slices.Contains(c.seen, p.ID)) {
			continue
		}
		if p.CreatedTime.After(next.at) {
			next = cursor{at: p.CreatedTime}
		}
		if p.CreatedTime.Equal(next.at) {
			next.seen = append(next.seen, p.ID)
		}
		if _, ok := authors[p.CreatedBy.ID]; !ok {
			authors[p.CreatedBy.ID] = n.author(ctx, creds, p.CreatedBy.ID)
		}
		events = append(events, node.Event{
			ID: p.ID,
			Outputs: node.Values{
				"title":        p.title(),
				"url":          p.URL,
				"page_id":      p.ID,
				"created_time": p.CreatedTime.UTC().Format(time.RFC3339),
				"author":       authors[p.CreatedBy.ID],
			},
		})
	}
	return events, next.String(), nil
}

// The name needs the "read user information" capability; without it the ID is used.
func (n NewPage) author(ctx context.Context, creds node.Credentials, id string) string {
	var u struct {
		Name string `json:"name"`
	}
	if err := call(ctx, n.Transport, creds.AccessToken, http.MethodGet, "/users/"+id, nil, &u); err != nil || u.Name == "" {
		return id
	}
	return u.Name
}
