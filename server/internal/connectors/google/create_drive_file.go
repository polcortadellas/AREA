package google

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"strings"

	"github.com/polcortadellas/AREA/server/internal/node"
)

const maxName = 255

// CreateDriveFile creates a text file in the user's Drive. The drive.file
// scope only lets AREA see the files it created itself.
type CreateDriveFile struct {
	Transport http.RoundTripper
}

func (CreateDriveFile) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "create_drive_file",
		Description: "Creates a text file in your Google Drive.",
	}
}

func (CreateDriveFile) InputSchema() node.Schema {
	return node.Schema{
		{Key: "name", Type: node.TypeString, Required: true, Description: "File name, e.g. report.txt. Cut at 255 characters."},
		{Key: "content", Type: node.TypeString, Required: true, Description: "Text of the file."},
	}
}

func (CreateDriveFile) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "file_id", Type: node.TypeString, Required: true, Description: "Drive ID of the file."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to open the file in Drive."},
	}
}

func (c CreateDriveFile) ValidateConfig(config node.Values) error {
	return c.InputSchema().Validate(config)
}

func (c CreateDriveFile) Execute(ctx context.Context, inputs node.Values, creds node.Credentials) (node.Values, error) {
	name, _ := inputs["name"].(string)
	name = strings.TrimSpace(lineBreaks.Replace(name))
	if name == "" {
		return nil, fmt.Errorf("%w: name is empty", node.ErrInvalidConfig)
	}
	if r := []rune(name); len(r) > maxName {
		name = string(r[:maxName])
	}
	content, _ := inputs["content"].(string)

	// One multipart/related request carries the metadata and the content.
	var body bytes.Buffer
	w := multipart.NewWriter(&body)
	meta, err := json.Marshal(map[string]string{"name": name, "mimeType": "text/plain"})
	if err != nil {
		return nil, err
	}
	for _, part := range []struct{ contentType, data string }{
		{"application/json; charset=UTF-8", string(meta)},
		{"text/plain; charset=UTF-8", content},
	} {
		pw, err := w.CreatePart(textproto.MIMEHeader{"Content-Type": {part.contentType}})
		if err != nil {
			return nil, err
		}
		if _, err := pw.Write([]byte(part.data)); err != nil {
			return nil, err
		}
	}
	if err := w.Close(); err != nil {
		return nil, err
	}

	var file struct {
		ID          string `json:"id"`
		WebViewLink string `json:"webViewLink"`
	}
	path := uploadURL + "?uploadType=multipart&fields=id,webViewLink"
	if err := call(ctx, c.Transport, creds.AccessToken, http.MethodPost, path, "multipart/related; boundary="+w.Boundary(), &body, &file); err != nil {
		return nil, err
	}
	return node.Values{"file_id": file.ID, "url": file.WebViewLink}, nil
}
