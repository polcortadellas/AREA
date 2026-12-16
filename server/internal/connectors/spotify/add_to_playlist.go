package spotify

import (
	"context"
	"net/http"
	"strings"

	"github.com/polcortadellas/AREA/server/internal/node"
)

type AddToPlaylist struct {
	Transport http.RoundTripper
}

func (AddToPlaylist) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "add_to_playlist",
		Description: "Adds a song to one of your playlists.",
	}
}

func (AddToPlaylist) InputSchema() node.Schema {
	return node.Schema{
		{Key: "playlist", Type: node.TypeString, Required: true, Description: "Playlist link (Share > Copy link), URI or ID. It must be yours or collaborative."},
		{Key: "track", Type: node.TypeString, Required: true, Description: "Song ID, URI or link, e.g. {{ trigger.track_id }}."},
	}
}

func (AddToPlaylist) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "snapshot_id", Type: node.TypeString, Required: true, Description: "Version of the playlist after the change."},
	}
}

// References are only checked once they are resolved, in Execute.
func (a AddToPlaylist) ValidateConfig(config node.Values) error {
	if err := a.InputSchema().Validate(config); err != nil {
		return err
	}
	for key, kind := range map[string]string{"playlist": "playlist", "track": "track"} {
		if v, _ := config[key].(string); !strings.Contains(v, "{{") {
			if _, err := parseID(kind, v); err != nil {
				return err
			}
		}
	}
	return nil
}

func (a AddToPlaylist) Execute(ctx context.Context, inputs node.Values, creds node.Credentials) (node.Values, error) {
	raw, _ := inputs["playlist"].(string)
	playlist, err := parseID("playlist", raw)
	if err != nil {
		return nil, err
	}
	raw, _ = inputs["track"].(string)
	track, err := parseID("track", raw)
	if err != nil {
		return nil, err
	}

	var out struct {
		SnapshotID string `json:"snapshot_id"`
	}
	// /tracks was replaced by /items and now answers 403.
	body := map[string][]string{"uris": {"spotify:track:" + track}}
	if err := call(ctx, a.Transport, creds.AccessToken, http.MethodPost, "/playlists/"+playlist+"/items", body, &out); err != nil {
		return nil, err
	}
	return node.Values{"snapshot_id": out.SnapshotID}, nil
}
