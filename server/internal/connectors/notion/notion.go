// Package notion is the Notion connector. Users link a workspace with OAuth2
// (internal/oauth) and choose the pages the integration may see. Notion tokens
// do not expire, so there is nothing to refresh.
package notion

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

var Service = node.Service{
	Name:        "notion",
	Description: "Pages in Notion databases.",
	OAuth2:      true,
}

const (
	apiURL  = "https://api.notion.com/v1"
	version = "2022-06-28"
	timeout = 10 * time.Second
	// Notion refuses rich text items longer than this.
	maxText = 2000
)

var (
	errNotLinked = errors.New("notion: the account is not linked")
	errRelink    = errors.New("notion: access was refused, link Notion again on the Services page")
	errNotShared = errors.New("notion: database not found: share it with the AREA integration (in Notion: ... > Connections), or link Notion again and select it")
)

var hexID = regexp.MustCompile(`[0-9a-fA-F]{32}$`)

// parseID accepts a database ID with or without dashes, or a notion.so link,
// and returns the 32 hex characters.
func parseID(raw string) (string, error) {
	s := strings.TrimSpace(raw)
	s, _, _ = strings.Cut(s, "?") // ?v= in a link is the view, not the database
	s, _, _ = strings.Cut(s, "#")
	s = strings.ReplaceAll(strings.TrimRight(s, "/"), "-", "")
	id := hexID.FindString(s)
	if id == "" || (len(s) != 32 && !strings.Contains(raw, "notion.")) {
		return "", fmt.Errorf("%w: database must be a Notion database ID or link", node.ErrInvalidConfig)
	}
	return strings.ToLower(id), nil
}

func validateDatabase(config node.Values) error {
	if v, _ := config["database"].(string); !strings.Contains(v, "{{") {
		_, err := parseID(v)
		return err
	}
	return nil
}

func call(ctx context.Context, transport http.RoundTripper, token, method, path string, body, out any) error {
	if token == "" {
		return errNotLinked
	}
	var payload io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			return err
		}
		payload = bytes.NewReader(data)
	}
	req, err := http.NewRequestWithContext(ctx, method, apiURL+path, payload)
	if err != nil {
		return fmt.Errorf("notion: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Notion-Version", version)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := (&http.Client{Transport: transport, Timeout: timeout}).Do(req)
	if err != nil {
		return fmt.Errorf("notion: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	data, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return fmt.Errorf("notion: reading the response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		var apiErr struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(data, &apiErr)
		switch resp.StatusCode {
		case http.StatusUnauthorized:
			return errRelink
		case http.StatusNotFound:
			return errNotShared
		}
		msg := apiErr.Message
		if msg == "" {
			msg = http.StatusText(resp.StatusCode)
		}
		return node.HTTPError(resp, fmt.Errorf("notion: %d %s", resp.StatusCode, msg))
	}
	if out != nil && json.Unmarshal(data, out) != nil {
		return errors.New("notion: unexpected response")
	}
	return nil
}

type richText []struct {
	PlainText string `json:"plain_text"`
}

func (r richText) String() string {
	var b strings.Builder
	for _, t := range r {
		b.WriteString(t.PlainText)
	}
	return b.String()
}

// textItems splits s into rich text items Notion accepts.
func textItems(s string) []map[string]any {
	var items []map[string]any
	runes := []rune(s)
	for len(runes) > 0 {
		n := min(len(runes), maxText)
		items = append(items, map[string]any{"type": "text", "text": map[string]string{"content": string(runes[:n])}})
		runes = runes[n:]
	}
	return items
}
