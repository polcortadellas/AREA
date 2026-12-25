package discord

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

const (
	botAPI   = "https://discord.com/api/v10"
	botAgent = "DiscordBot (https://github.com/polcortadellas/AREA, 1.0)"
	pageSize = 100
	// Discord's epoch, 2015-01-01, in Unix milliseconds.
	discordEpochMs = 1420070400000
	// Only messages people write fire: plain messages and replies, not joins or pins.
	typeDefault = 0
	typeReply   = 19
)

var (
	channelIDRe = regexp.MustCompile(`^[0-9]{1,20}$`)
	errNoBot    = fmt.Errorf("%w: this server has no Discord bot, DISCORD_BOT_TOKEN is not set", node.ErrInvalidConfig)
)

// NewMessage fires once per message people write in a channel, read by the
// team's Discord bot. The cursor is the newest message ID seen (IDs grow over
// time), and the first poll only records it.
type NewMessage struct {
	node.NoWebhook
	Transport http.RoundTripper
	// Token is the bot token from DISCORD_BOT_TOKEN; empty means there is no bot.
	Token string
	// Now is used by tests; nil means time.Now.
	Now func() time.Time
}

type botMessage struct {
	ID        string    `json:"id"`
	Type      int       `json:"type"`
	Content   string    `json:"content"`
	Timestamp time.Time `json:"timestamp"`
	WebhookID string    `json:"webhook_id"`
	Author    struct {
		Username   string `json:"username"`
		GlobalName string `json:"global_name"`
		Bot        bool   `json:"bot"`
	} `json:"author"`
	snowflake uint64
}

func (NewMessage) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "new_message",
		Description: "Someone writes a message in a Discord channel the team bot can read. Messages from bots and webhooks are ignored.",
	}
}

func (NewMessage) InputSchema() node.Schema {
	return node.Schema{
		{Key: "channel_id", Type: node.TypeString, Required: true, Description: "Channel ID (Developer Mode on, then right-click the channel > Copy Channel ID). The team bot must be in that server."},
	}
}

func (NewMessage) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "author", Type: node.TypeString, Required: true, Description: "Display name of the author."},
		{Key: "content", Type: node.TypeString, Required: true, Description: "Message text."},
		{Key: "channel_id", Type: node.TypeString, Required: true, Description: "ID of the channel."},
		{Key: "message_id", Type: node.TypeString, Required: true, Description: "ID of the message."},
		{Key: "link", Type: node.TypeString, Required: true, Description: "Link that opens the message in Discord."},
		{Key: "date", Type: node.TypeString, Required: true, Description: "When it was sent (RFC 3339)."},
	}
}

func (n NewMessage) ValidateConfig(config node.Values) error {
	if err := n.InputSchema().Validate(config); err != nil {
		return err
	}
	if n.Token == "" {
		return errNoBot
	}
	_, err := channelID(config)
	return err
}

// Only digits reach the URL, checked on save and before every call.
func channelID(config node.Values) (string, error) {
	id, _ := config["channel_id"].(string)
	if !channelIDRe.MatchString(id) {
		return "", fmt.Errorf("%w: channel_id must be a Discord channel ID (digits only)", node.ErrInvalidConfig)
	}
	return id, nil
}

func (n NewMessage) Poll(ctx context.Context, config node.Values, cursor string, _ node.Credentials) ([]node.Event, string, error) {
	if n.Token == "" {
		return nil, "", errNoBot
	}
	channel, err := channelID(config)
	if err != nil {
		return nil, "", err
	}
	if cursor == "" {
		return n.firstCursor(ctx, channel)
	}
	after, err := strconv.ParseUint(cursor, 10, 64)
	if err != nil {
		return nil, "", fmt.Errorf("discord.new_message: invalid cursor %q", cursor)
	}

	// The 100 messages right after the cursor; more wait for the next poll.
	var page []botMessage
	if err := n.get(ctx, "/channels/"+channel+"/messages?after="+cursor+"&limit="+strconv.Itoa(pageSize), &page); err != nil {
		return nil, "", err
	}
	newer := newerThan(page, after)
	if len(newer) == 0 {
		return nil, cursor, nil
	}
	next := strconv.FormatUint(newer[len(newer)-1].snowflake, 10)

	events, err := n.events(ctx, channel, newer)
	if err != nil {
		return nil, "", err
	}
	return events, next, nil
}

func (n NewMessage) firstCursor(ctx context.Context, channel string) ([]node.Event, string, error) {
	var page []botMessage
	if err := n.get(ctx, "/channels/"+channel+"/messages?limit=1", &page); err != nil {
		return nil, "", err
	}
	if newer := newerThan(page, 0); len(newer) > 0 {
		return nil, newer[len(newer)-1].ID, nil
	}
	// An empty channel starts from now, so its first message still fires.
	now := time.Now()
	if n.Now != nil {
		now = n.Now()
	}
	ms := max(now.UnixMilli()-discordEpochMs, 0)
	return nil, strconv.FormatInt(ms<<22, 10), nil
}

// newerThan keeps the messages after the cursor, oldest first, whatever order Discord used.
func newerThan(page []botMessage, after uint64) []botMessage {
	var out []botMessage
	for _, m := range page {
		id, err := strconv.ParseUint(m.ID, 10, 64)
		if err != nil || id <= after {
			continue
		}
		m.snowflake = id
		out = append(out, m)
	}
	slices.SortFunc(out, func(a, b botMessage) int { return cmpUint(a.snowflake, b.snowflake) })
	return out
}

func cmpUint(a, b uint64) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

// Bot and webhook messages never fire, so a workflow posting to its own channel cannot restart itself.
func (n NewMessage) events(ctx context.Context, channel string, msgs []botMessage) ([]node.Event, error) {
	var events []node.Event
	guild := ""
	for _, m := range msgs {
		if m.Author.Bot || m.WebhookID != "" || (m.Type != typeDefault && m.Type != typeReply) {
			continue
		}
		if guild == "" {
			var err error
			if guild, err = n.guildOf(ctx, channel); err != nil {
				return nil, err
			}
		}
		author := m.Author.GlobalName
		if author == "" {
			author = m.Author.Username
		}
		events = append(events, node.Event{
			ID: m.ID,
			Outputs: node.Values{
				"author":     author,
				"content":    m.Content,
				"channel_id": channel,
				"message_id": m.ID,
				"link":       "https://discord.com/channels/" + guild + "/" + channel + "/" + m.ID,
				"date":       m.Timestamp.UTC().Format(time.RFC3339),
			},
		})
	}
	return events, nil
}

// Direct messages have no server, and Discord links them under @me.
func (n NewMessage) guildOf(ctx context.Context, channel string) (string, error) {
	var c struct {
		GuildID string `json:"guild_id"`
	}
	if err := n.get(ctx, "/channels/"+channel, &c); err != nil {
		return "", err
	}
	if c.GuildID == "" {
		return "@me", nil
	}
	return c.GuildID, nil
}

// The token only goes in the Authorization header, never in an error.
func (n NewMessage) get(ctx context.Context, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, botAPI+path, nil)
	if err != nil {
		return errors.New("discord: cannot build the request")
	}
	req.Header.Set("Authorization", "Bot "+n.Token)
	req.Header.Set("User-Agent", botAgent)

	client := &http.Client{
		Transport:     n.Transport,
		Timeout:       timeout,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	resp, err := client.Do(req)
	if err != nil {
		var urlErr *url.Error
		if errors.As(err, &urlErr) {
			err = urlErr.Err
		}
		return fmt.Errorf("discord: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	data, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return fmt.Errorf("discord: reading the response: %w", err)
	}
	if err := botError(resp, data); err != nil {
		return err
	}
	if json.Unmarshal(data, out) != nil {
		return errors.New("discord: unexpected response")
	}
	return nil
}

func botError(resp *http.Response, data []byte) error {
	switch resp.StatusCode {
	case http.StatusUnauthorized:
		return errors.New("discord: the bot token was refused, check DISCORD_BOT_TOKEN")
	case http.StatusForbidden:
		return errors.New("discord: the bot cannot read this channel: invite it to the server and give it View Channel and Read Message History")
	case http.StatusNotFound:
		return errors.New("discord: unknown channel, or the bot is not in its server")
	}
	if resp.StatusCode >= 200 && resp.StatusCode <= 299 {
		return nil
	}
	var apiErr struct {
		Message string `json:"message"`
	}
	_ = json.Unmarshal(data, &apiErr)
	if apiErr.Message == "" {
		apiErr.Message = http.StatusText(resp.StatusCode)
	}
	return node.HTTPError(resp, fmt.Errorf("discord: %d %s", resp.StatusCode, apiErr.Message))
}
