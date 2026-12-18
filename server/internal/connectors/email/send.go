package email

import (
	"context"
	"errors"
	"fmt"
	netmail "net/mail"
	"strings"

	"github.com/polcortadellas/AREA/server/internal/mail"
	"github.com/polcortadellas/AREA/server/internal/node"
)

const maxAddress = 254

var lineBreaks = strings.NewReplacer("\r\n", " ", "\r", " ", "\n", " ")

type Send struct {
	Sender mail.Sender
}

func (Send) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "send",
		Description: "Sends a plain-text e-mail to the workflow's owner.",
	}
}

func (Send) InputSchema() node.Schema {
	return node.Schema{
		{Key: "to", Type: node.TypeString, Required: true, Description: "Your own verified e-mail address: only the workflow's owner can receive. Cannot use {{ }} references."},
		{Key: "subject", Type: node.TypeString, Required: true, Description: "Subject line. Line breaks are replaced by spaces."},
		{Key: "body", Type: node.TypeString, Required: true, Description: "Plain-text message."},
	}
}

func (Send) OutputSchema() node.Schema {
	return nil
}

func (s Send) ValidateConfig(config node.Values) error {
	if err := s.InputSchema().Validate(config); err != nil {
		return err
	}
	to, _ := config["to"].(string)
	return checkAddress(to)
}

func (s Send) Execute(ctx context.Context, inputs node.Values, _ node.Credentials) (node.Values, error) {
	if s.Sender == nil {
		return nil, errors.New("email: no mail sender is configured")
	}
	to, _ := inputs["to"].(string)
	if err := checkAddress(to); err != nil {
		return nil, err
	}
	subject, _ := inputs["subject"].(string)
	body, _ := inputs["body"].(string)

	// A subject filled from a trigger (an issue title, say) may hold line
	// breaks, which mail.SMTP refuses in a header.
	if err := s.Sender.Send(ctx, to, lineBreaks.Replace(subject), body); err != nil {
		return nil, fmt.Errorf("email: send: %w", err)
	}
	return node.Values{}, nil
}

// Only the owner can receive, so the server's SMTP account cannot send spam (F-22).
func (Send) CheckOwner(config node.Values, owner node.Owner) error {
	to, _ := config["to"].(string)
	if owner.VerifiedEmail == "" || !strings.EqualFold(to, owner.VerifiedEmail) {
		return fmt.Errorf("%w: to must be your own verified e-mail address", node.ErrInvalidConfig)
	}
	return nil
}

// The address goes straight into SMTP RCPT TO, so only a bare address is
// accepted: no display name, no list, no {{ }} reference.
func checkAddress(raw string) error {
	addr, err := netmail.ParseAddress(raw)
	if err != nil || addr.Name != "" || addr.Address != raw || len(raw) > maxAddress {
		return fmt.Errorf("%w: to must be one e-mail address, like name@example.com", node.ErrInvalidConfig)
	}
	return nil
}
