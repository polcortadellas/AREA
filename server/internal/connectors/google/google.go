// Package google is the Google connector (Gmail and Drive). Users link their
// account with OAuth2 (internal/oauth), and every call is made with that
// user's token, which internal/oauth refreshes before it expires.
package google

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

var Service = node.Service{
	Name:        "google",
	Description: "Gmail and Google Drive.",
	OAuth2:      true,
}

const (
	gmailURL  = "https://gmail.googleapis.com/gmail/v1/users/me"
	uploadURL = "https://www.googleapis.com/upload/drive/v3/files"
	timeout   = 10 * time.Second
)

var (
	errNotLinked = errors.New("google: the account is not linked")
	// Accounts linked before Gmail and Drive were added only granted sign-in scopes.
	errRelink = errors.New("google: access was refused, link Google again on the Services page to grant Gmail and Drive access")
)

// call sends body (nil for none) with the given content type and decodes a
// JSON answer into out (nil to ignore it).
func call(ctx context.Context, transport http.RoundTripper, token, method, url, contentType string, body io.Reader, out any) error {
	if token == "" {
		return errNotLinked
	}
	req, err := http.NewRequestWithContext(ctx, method, url, body)
	if err != nil {
		return fmt.Errorf("google: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}

	resp, err := (&http.Client{Transport: transport, Timeout: timeout}).Do(req)
	if err != nil {
		return fmt.Errorf("google: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	data, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return fmt.Errorf("google: reading the response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		var apiErr struct {
			Error struct {
				Message string `json:"message"`
				Status  string `json:"status"`
			} `json:"error"`
		}
		_ = json.Unmarshal(data, &apiErr)
		if resp.StatusCode == http.StatusUnauthorized ||
			resp.StatusCode == http.StatusForbidden && apiErr.Error.Status == "PERMISSION_DENIED" {
			return fmt.Errorf("%w (%d %s)", errRelink, resp.StatusCode, apiErr.Error.Message)
		}
		if apiErr.Error.Message == "" {
			apiErr.Error.Message = http.StatusText(resp.StatusCode)
		}
		return node.HTTPError(resp, fmt.Errorf("google: %d %s", resp.StatusCode, apiErr.Error.Message))
	}
	if out != nil && json.Unmarshal(data, out) != nil {
		return errors.New("google: unexpected response")
	}
	return nil
}
