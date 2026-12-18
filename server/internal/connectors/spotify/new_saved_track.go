package spotify

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// NewSavedTrack fires once per song the user likes. The cursor is the
// added_at time of the newest liked song seen, and the first poll only
// records it.
type NewSavedTrack struct {
	node.NoWebhook
	Transport http.RoundTripper
	// Now is used by tests; nil means time.Now.
	Now func() time.Time
}

func (NewSavedTrack) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "new_saved_track",
		Description: "You like a song (it is added to Liked Songs).",
	}
}

func (NewSavedTrack) InputSchema() node.Schema { return node.Schema{} }

func (NewSavedTrack) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "name", Type: node.TypeString, Required: true, Description: "Song title."},
		{Key: "artists", Type: node.TypeString, Required: true, Description: "Artists, comma-separated."},
		{Key: "album", Type: node.TypeString, Required: true, Description: "Album name."},
		{Key: "track_id", Type: node.TypeString, Required: true, Description: "Spotify ID of the song, e.g. for add_to_playlist."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the song in Spotify."},
	}
}

func (n NewSavedTrack) ValidateConfig(config node.Values) error {
	return n.InputSchema().Validate(config)
}

func (n NewSavedTrack) Poll(ctx context.Context, _ node.Values, cursor string, creds node.Credentials) ([]node.Event, string, error) {
	var last time.Time
	if cursor != "" {
		var err error
		if last, err = time.Parse(time.RFC3339, cursor); err != nil {
			return nil, "", fmt.Errorf("spotify.new_saved_track: invalid cursor %q: %w", cursor, err)
		}
	}

	// Newest first. More than 50 liked songs between two polls would lose the oldest ones.
	var page struct {
		Items []struct {
			AddedAt time.Time `json:"added_at"`
			Track   struct {
				ID      string `json:"id"`
				Name    string `json:"name"`
				Artists []struct {
					Name string `json:"name"`
				} `json:"artists"`
				Album struct {
					Name string `json:"name"`
				} `json:"album"`
				ExternalURLs struct {
					Spotify string `json:"spotify"`
				} `json:"external_urls"`
			} `json:"track"`
		} `json:"items"`
	}
	if err := call(ctx, n.Transport, creds.AccessToken, http.MethodGet, "/me/tracks?limit=50", nil, &page); err != nil {
		return nil, "", err
	}

	newest := last
	if cursor == "" {
		newest = time.Now().UTC().Truncate(time.Second)
		if n.Now != nil {
			newest = n.Now().UTC().Truncate(time.Second)
		}
		if len(page.Items) > 0 {
			newest = page.Items[0].AddedAt
		}
		return nil, newest.UTC().Format(time.RFC3339), nil
	}

	var events []node.Event
	for i := len(page.Items) - 1; i >= 0; i-- {
		item := page.Items[i]
		if !item.AddedAt.After(last) {
			continue
		}
		if item.AddedAt.After(newest) {
			newest = item.AddedAt
		}
		artists := make([]string, len(item.Track.Artists))
		for j, a := range item.Track.Artists {
			artists[j] = a.Name
		}
		events = append(events, node.Event{
			// Unliking and liking the same song again is a new event.
			ID: item.Track.ID + "@" + item.AddedAt.UTC().Format(time.RFC3339),
			Outputs: node.Values{
				"name":     item.Track.Name,
				"artists":  strings.Join(artists, ", "),
				"album":    item.Track.Album.Name,
				"track_id": item.Track.ID,
				"url":      item.Track.ExternalURLs.Spotify,
			},
		})
	}
	return events, newest.UTC().Format(time.RFC3339), nil
}
