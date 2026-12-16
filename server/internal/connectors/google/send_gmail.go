package google

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"mime"
	"net/http"
	netmail "net/mail"
	"strings"

	"github.com/polcortadellas/AREA/server/internal/node"
)

const maxAddress = 254

var lineBreaks = strings.NewReplacer("\r\n", " ", "\r", " ", "\n", " ")

// SendGmail sends a plain-text e-mail from the linked Gmail account.
type SendGmail struct {
	Transport http.RoundTripper
}

func (SendGmail) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "send_gmail",
		Description: "Sends a plain-text e-mail from your Gmail account.",
	}
}

func (SendGmail) InputSchema() node.Schema {
	return node.Schema{
		{Key: "to", Type: node.TypeString, Required: true, Description: "One recipient address, like name@example.com. Cannot use {{ }} references."},
		{Key: "subject", Type: node.TypeString, Required: true, Description: "Subject. Line breaks become spaces."},
		{Key: "body", Type: node.TypeString, Required: true, Description: "Text of the e-mail."},
	}
}

func (SendGmail) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "message_id", Type: node.TypeString, Required: true, Description: "Gmail ID of the sent message."},
	}
}

func (s SendGmail) ValidateConfig(config node.Values) error {
	if err := s.InputSchema().Validate(config); err != nil {
		return err
	}
	to, _ := config["to"].(string)
	return checkAddress(to)
}

func (s SendGmail) Execute(ctx context.Context, inputs node.Values, creds node.Credentials) (node.Values, error) {
	to, _ := inputs["to"].(string)
	if err := checkAddress(to); err != nil {
		return nil, err
	}
	subject, _ := inputs["subject"].(string)
	body, _ := inputs["body"].(string)

	var msg bytes.Buffer
	msg.WriteString("To: " + to + "\r\n")
	msg.WriteString("Subject: " + mime.BEncoding.Encode("UTF-8", lineBreaks.Replace(subject)) + "\r\n")
	msg.WriteString("MIME-Version: 1.0\r\n")
	msg.WriteString("Content-Type: text/plain; charset=UTF-8\r\n")
	msg.WriteString("Content-Transfer-Encoding: base64\r\n\r\n")
	msg.WriteString(base64.StdEncoding.EncodeToString([]byte(body)))

	payload, err := json.Marshal(map[string]string{"raw": base64.URLEncoding.EncodeToString(msg.Bytes())})
	if err != nil {
		return nil, err
	}
	var sent struct {
		ID string `json:"id"`
	}
	if err := call(ctx, s.Transport, creds.AccessToken, http.MethodPost, gmailURL+"/messages/send", "application/json", bytes.NewReader(payload), &sent); err != nil {
		return nil, err
	}
	return node.Values{"message_id": sent.ID}, nil
}

// The address goes straight into the To header, so only a bare address is
// accepted: no display name, no list, no {{ }} reference.
func checkAddress(raw string) error {
	addr, err := netmail.ParseAddress(raw)
	if err != nil || addr.Name != "" || addr.Address != raw || len(raw) > maxAddress {
		return fmt.Errorf("%w: to must be one e-mail address, like name@example.com", node.ErrInvalidConfig)
	}
	return nil
}
