package google

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// Mails sent from the linked account never fire, so a send_gmail reaction to
// yourself cannot start its own workflow again.
const notSent = "-in:sent -in:chats -in:drafts"

// At most this many new messages are read per poll; older ones would be lost.
const maxMessages = 25

// NewGmail fires once per message that matches a Gmail search. The cursor is
// the internal date (Unix ms) of the newest message seen, and the first poll
// only records it.
type NewGmail struct {
	node.NoWebhook
	Transport http.RoundTripper
	// Now is used by tests; nil means time.Now.
	Now func() time.Time
}

func (NewGmail) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "new_gmail",
		Description: "A new e-mail that matches a Gmail search arrives.",
	}
}

func (NewGmail) InputSchema() node.Schema {
	return node.Schema{
		{Key: "query", Type: node.TypeString, Description: "Gmail search, e.g. from:alice@example.com subject:invoice. Empty means every new e-mail. Mails you send yourself are ignored."},
	}
}

func (NewGmail) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "from", Type: node.TypeString, Required: true, Description: "Sender, as in the From header."},
		{Key: "subject", Type: node.TypeString, Required: true, Description: "Subject."},
		{Key: "snippet", Type: node.TypeString, Required: true, Description: "Start of the text, as shown in the inbox."},
		{Key: "date", Type: node.TypeString, Required: true, Description: "When Gmail received it, RFC 3339."},
		{Key: "message_id", Type: node.TypeString, Required: true, Description: "Gmail ID of the message."},
		{Key: "url", Type: node.TypeString, Required: true, Description: "Link to the message in Gmail."},
	}
}

func (n NewGmail) ValidateConfig(config node.Values) error {
	if err := n.InputSchema().Validate(config); err != nil {
		return err
	}
	if q, _ := config["query"].(string); strings.Contains(q, "{{") {
		return fmt.Errorf("%w: query cannot use {{ }} references", node.ErrInvalidConfig)
	}
	return nil
}

type gmailMessage struct {
	ID           string `json:"id"`
	Snippet      string `json:"snippet"`
	InternalDate string `json:"internalDate"`
	Payload      struct {
		Headers []struct {
			Name  string `json:"name"`
			Value string `json:"value"`
		} `json:"headers"`
	} `json:"payload"`
	received int64
}

func (m gmailMessage) header(name string) string {
	for _, h := range m.Payload.Headers {
		if strings.EqualFold(h.Name, name) {
			return h.Value
		}
	}
	return ""
}

func (n NewGmail) Poll(ctx context.Context, config node.Values, cursor string, creds node.Credentials) ([]node.Event, string, error) {
	query, _ := config["query"].(string)
	query = strings.TrimSpace(query + " " + notSent)
	var last int64
	if cursor != "" {
		var err error
		if last, err = strconv.ParseInt(cursor, 10, 64); err != nil {
			return nil, "", fmt.Errorf("google.new_gmail: invalid cursor %q: %w", cursor, err)
		}
		// after: counts in seconds; the exact cut is made below in milliseconds.
		query += " after:" + strconv.FormatInt(last/1000, 10)
	}

	limit := maxMessages
	if cursor == "" {
		limit = 1
	}
	var list struct {
		Messages []struct {
			ID string `json:"id"`
		} `json:"messages"`
	}
	path := gmailURL + "/messages?maxResults=" + strconv.Itoa(limit) + "&q=" + url.QueryEscape(query)
	if err := call(ctx, n.Transport, creds.AccessToken, http.MethodGet, path, "", nil, &list); err != nil {
		return nil, "", err
	}

	var messages []gmailMessage
	for _, item := range list.Messages {
		var m gmailMessage
		path := gmailURL + "/messages/" + url.PathEscape(item.ID) +
			"?format=metadata&metadataHeaders=From&metadataHeaders=Subject"
		if err := call(ctx, n.Transport, creds.AccessToken, http.MethodGet, path, "", nil, &m); err != nil {
			return nil, "", err
		}
		var err error
		if m.received, err = strconv.ParseInt(m.InternalDate, 10, 64); err != nil {
			return nil, "", fmt.Errorf("google.new_gmail: message %s has no date", m.ID)
		}
		messages = append(messages, m)
	}
	slices.SortFunc(messages, func(a, b gmailMessage) int { return cmp.Compare(a.received, b.received) })

	if cursor == "" {
		newest := time.Now
		if n.Now != nil {
			newest = n.Now
		}
		last = newest().UnixMilli()
		if len(messages) > 0 {
			last = messages[len(messages)-1].received
		}
		return nil, strconv.FormatInt(last, 10), nil
	}

	newest := last
	var events []node.Event
	for _, m := range messages {
		if m.received <= last {
			continue
		}
		newest = max(newest, m.received)
		events = append(events, node.Event{
			ID: m.ID,
			Outputs: node.Values{
				"from":       m.header("From"),
				"subject":    m.header("Subject"),
				"snippet":    m.Snippet,
				"date":       time.UnixMilli(m.received).UTC().Format(time.RFC3339),
				"message_id": m.ID,
				"url":        "https://mail.google.com/mail/u/0/#all/" + m.ID,
			},
		})
	}
	return events, strconv.FormatInt(newest, 10), nil
}
