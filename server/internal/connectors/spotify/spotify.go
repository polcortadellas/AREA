// Package spotify is the Spotify connector. Users link their account with
// OAuth2 (internal/oauth), and every call is made with that user's token,
// which internal/oauth refreshes before it expires.
package spotify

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
	Name:        "spotify",
	Description: "Spotify liked songs and playlists.",
	OAuth2:      true,
}

const (
	apiURL  = "https://api.spotify.com/v1"
	timeout = 10 * time.Second
)

var (
	errNotLinked = errors.New("spotify: the account is not linked")
	// While the app is in Development Mode, only the accounts added in the
	// Spotify dashboard (User Management) may use it.
	errAllowlist = errors.New("spotify: this Spotify account is not allowed to use the app yet: the team must add it in the Spotify developer dashboard (User Management)")
	// Development Mode apps only work while their owner pays for Premium.
	errPremium = errors.New("spotify: the owner of the Spotify app needs an active Premium subscription; after subscribing it can take a few hours to work")
	errRelink  = errors.New("spotify: access was refused, link Spotify again on the Services page")
)

// Spotify IDs are 22 base-62 characters.
var idRe = regexp.MustCompile(`^[0-9A-Za-z]{22}$`)

// parseID accepts a bare ID, a spotify:<kind>:<id> URI or an
// https://open.spotify.com/<kind>/<id> link, and returns the bare ID.
func parseID(kind, raw string) (string, error) {
	s := strings.TrimSpace(raw)
	if rest, ok := strings.CutPrefix(s, "spotify:"+kind+":"); ok {
		s = rest
	} else if rest, ok := strings.CutPrefix(s, "https://open.spotify.com/"+kind+"/"); ok {
		s, _, _ = strings.Cut(rest, "?")
	}
	if !idRe.MatchString(s) {
		return "", fmt.Errorf("%w: %s must be a Spotify %s ID, URI or link", node.ErrInvalidConfig, kind, kind)
	}
	return s, nil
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
		return fmt.Errorf("spotify: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := (&http.Client{Transport: transport, Timeout: timeout}).Do(req)
	if err != nil {
		return fmt.Errorf("spotify: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	data, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return fmt.Errorf("spotify: reading the response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		var apiErr struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		_ = json.Unmarshal(data, &apiErr)
		msg := apiErr.Error.Message
		if msg == "" {
			// Some refusals come as plain text instead of JSON.
			msg = strings.TrimSpace(string(data[:min(len(data), 200)]))
		}
		switch {
		case resp.StatusCode == http.StatusForbidden && strings.Contains(strings.ToLower(msg), "premium"):
			return errPremium
		case resp.StatusCode == http.StatusForbidden && strings.Contains(strings.ToLower(msg), "not registered"):
			return errAllowlist
		case resp.StatusCode == http.StatusUnauthorized:
			return fmt.Errorf("%w (%s)", errRelink, msg)
		}
		if msg == "" {
			msg = http.StatusText(resp.StatusCode)
		}
		return node.HTTPError(resp, fmt.Errorf("spotify: %d %s", resp.StatusCode, msg))
	}
	if out != nil && json.Unmarshal(data, out) != nil {
		return errors.New("spotify: unexpected response")
	}
	return nil
}
