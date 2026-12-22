package discord_test

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/polcortadellas/AREA/server/internal/connectors/discord"
	"github.com/polcortadellas/AREA/server/internal/node"
)

const (
	botToken = "bot-secret-token"
	channel  = "111"
)

var channelConfig = node.Values{"channel_id": channel}

// fakeBot answers like the bot API: the message list with status and messages,
// and the channel itself (in guild 900). It records every request.
type fakeBot struct {
	status     int
	messages   string
	retryAfter string
	requests   []string
	auth       string
	agent      string
}

func (f *fakeBot) transport(t *testing.T) http.RoundTripper {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.requests = append(f.requests, r.URL.RequestURI())
		f.auth, f.agent = r.Header.Get("Authorization"), r.Header.Get("User-Agent")
		w.Header().Set("Content-Type", "application/json")
		if !strings.HasSuffix(r.URL.Path, "/messages") {
			_, _ = io.WriteString(w, `{"id": "`+channel+`", "guild_id": "900"}`)
			return
		}
		if f.retryAfter != "" {
			w.Header().Set("Retry-After", f.retryAfter)
		}
		w.WriteHeader(f.status)
		_, _ = io.WriteString(w, f.messages)
	}))
	t.Cleanup(srv.Close)
	target, _ := url.Parse(srv.URL)
	return roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "discord.com" {
			t.Errorf("request to %s, want discord.com", r.URL.Host)
		}
		r = r.Clone(r.Context())
		r.URL.Scheme, r.URL.Host = target.Scheme, target.Host
		return http.DefaultTransport.RoundTrip(r)
	})
}

type msgOpts struct {
	bot, webhook bool
	kind         int
}

func msg(id, author, content string, o msgOpts) string {
	webhook := ""
	if o.webhook {
		webhook = `"webhook_id": "555",`
	}
	return fmt.Sprintf(`{"id": %q, "type": %d, "channel_id": %q, %s
		"author": {"id": "7", "username": %q, "global_name": %q, "bot": %t},
		"content": %q, "timestamp": "2026-12-22T10:00:00.000000+00:00"}`,
		id, o.kind, channel, webhook, strings.ToLower(author), author, o.bot, content)
}

func list(msgs ...string) string { return "[" + strings.Join(msgs, ",") + "]" }

func newTrigger(t *testing.T, f *fakeBot) discord.NewMessage {
	return discord.NewMessage{Transport: f.transport(t), Token: botToken}
}

func TestNewMessageFirstPollOnlyRecordsTheNewest(t *testing.T) {
	fake := &fakeBot{status: http.StatusOK, messages: list(msg("1003", "Ana", "latest", msgOpts{}))}

	events, next, err := newTrigger(t, fake).Poll(t.Context(), channelConfig, "", node.Credentials{})

	if err != nil || len(events) != 0 || next != "1003" {
		t.Fatalf("got %d events, cursor %q, err %v; want none, cursor 1003", len(events), next, err)
	}
	if len(fake.requests) != 1 || fake.requests[0] != "/api/v10/channels/111/messages?limit=1" {
		t.Errorf("requests = %v", fake.requests)
	}
	if fake.auth != "Bot "+botToken || !strings.HasPrefix(fake.agent, "DiscordBot (") {
		t.Errorf("Authorization %q, User-Agent %q", fake.auth, fake.agent)
	}
}

func TestNewMessageFirstPollOnAnEmptyChannelStartsFromNow(t *testing.T) {
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	fake := &fakeBot{status: http.StatusOK, messages: `[]`}
	trigger := newTrigger(t, fake)
	trigger.Now = func() time.Time { return now }

	_, next, err := trigger.Poll(t.Context(), channelConfig, "", node.Credentials{})

	// A snowflake holds the milliseconds since 2015-01-01 in its top bits.
	want := strconv.FormatUint(uint64(now.UnixMilli()-1420070400000)<<22, 10)
	if err != nil || next != want {
		t.Fatalf("cursor %q, err %v; want %s", next, err, want)
	}
}

func TestNewMessageFiresEachNewMessageInOrder(t *testing.T) {
	// Newest first, like Discord. 99 < 100 as numbers but not as strings.
	fake := &fakeBot{status: http.StatusOK, messages: list(
		msg("105", "Ana", "", msgOpts{kind: 7}),
		msg("104", "Dee", "second", msgOpts{}),
		msg("103", "Hook", "from a webhook", msgOpts{webhook: true}),
		msg("102", "AREA", "from a bot", msgOpts{bot: true}),
		msg("101", "Bea", "first", msgOpts{kind: 19}),
	)}

	events, next, err := newTrigger(t, fake).Poll(t.Context(), channelConfig, "99", node.Credentials{})

	if err != nil {
		t.Fatal(err)
	}
	if len(events) != 2 || events[0].ID != "101" || events[1].ID != "104" || next != "105" {
		t.Fatalf("got %+v, cursor %q; want 101 then 104, cursor 105", events, next)
	}
	if fake.requests[0] != "/api/v10/channels/111/messages?after=99&limit=100" {
		t.Errorf("first request = %s", fake.requests[0])
	}
	want := node.Values{
		"author": "Dee", "content": "second", "channel_id": channel, "message_id": "104",
		"link": "https://discord.com/channels/900/111/104", "date": "2026-12-22T10:00:00Z",
	}
	for _, out := range (discord.NewMessage{}).OutputSchema() {
		if events[1].Outputs[out.Key] != want[out.Key] {
			t.Errorf("%s = %v, want %v", out.Key, events[1].Outputs[out.Key], want[out.Key])
		}
	}
}

func TestNewMessageWithNothingNewKeepsTheCursor(t *testing.T) {
	fake := &fakeBot{status: http.StatusOK, messages: `[]`}

	events, next, err := newTrigger(t, fake).Poll(t.Context(), channelConfig, "99", node.Credentials{})

	if err != nil || len(events) != 0 || next != "99" {
		t.Fatalf("got %d events, cursor %q, err %v", len(events), next, err)
	}
	if len(fake.requests) != 1 {
		t.Errorf("requests = %v, want only the message list", fake.requests)
	}
}

func TestNewMessageErrors(t *testing.T) {
	cases := []struct {
		status    int
		wantHint  string
		retryable bool
	}{
		{http.StatusUnauthorized, "DISCORD_BOT_TOKEN", false},
		{http.StatusForbidden, "Read Message History", false},
		{http.StatusNotFound, "unknown channel", false},
		{http.StatusTooManyRequests, "429", true},
		{http.StatusBadGateway, "502", true},
	}
	for _, tc := range cases {
		t.Run(strconv.Itoa(tc.status), func(t *testing.T) {
			fake := &fakeBot{status: tc.status, messages: `{"message": "refused"}`}

			events, next, err := newTrigger(t, fake).Poll(t.Context(), channelConfig, "99", node.Credentials{})

			if err == nil || events != nil || next != "" {
				t.Fatalf("got %d events, cursor %q, err %v; want an error", len(events), next, err)
			}
			if !strings.Contains(err.Error(), tc.wantHint) || strings.Contains(err.Error(), botToken) {
				t.Errorf("error %q: want %q in it and no token", err, tc.wantHint)
			}
			if retry, _ := node.Retryable(err); retry != tc.retryable {
				t.Errorf("retryable = %t, want %t", retry, tc.retryable)
			}
		})
	}
}

func TestNewMessageCatchesUpAfterARateLimit(t *testing.T) {
	fake := &fakeBot{status: http.StatusTooManyRequests, retryAfter: "2", messages: `{"message": "You are being rate limited."}`}
	trigger := newTrigger(t, fake)

	_, _, err := trigger.Poll(t.Context(), channelConfig, "99", node.Credentials{})
	if retry, wait := node.Retryable(err); !retry || wait != 2*time.Second {
		t.Fatalf("got %v (retryable %t, wait %s), want a retryable error waiting 2s", err, retry, wait)
	}

	// The scheduler keeps the old cursor, so the next poll still gets the message.
	fake.status, fake.retryAfter, fake.messages = http.StatusOK, "", list(msg("100", "Ana", "hello", msgOpts{}))
	events, next, err := trigger.Poll(t.Context(), channelConfig, "99", node.Credentials{})
	if err != nil || len(events) != 1 || next != "100" {
		t.Fatalf("after the rate limit: %d events, cursor %q, err %v", len(events), next, err)
	}
}

func TestNewMessageValidatesTheChannelID(t *testing.T) {
	trigger := discord.NewMessage{Token: botToken}
	if err := trigger.ValidateConfig(node.Values{"channel_id": "1234567890123456789"}); err != nil {
		t.Errorf("valid channel ID: %v", err)
	}
	for _, id := range []any{"", "12a", "../users/@me", "111?limit=1", "{{ trigger.channel_id }}", "123456789012345678901", 111} {
		if err := trigger.ValidateConfig(node.Values{"channel_id": id}); !errors.Is(err, node.ErrInvalidConfig) {
			t.Errorf("channel_id %v: got %v, want ErrInvalidConfig", id, err)
		}
	}

	fake := &fakeBot{status: http.StatusOK, messages: `[]`}
	if _, _, err := newTrigger(t, fake).Poll(t.Context(), node.Values{"channel_id": "../users/@me"}, "99", node.Credentials{}); !errors.Is(err, node.ErrInvalidConfig) {
		t.Errorf("poll with a bad channel ID: got %v", err)
	}
	if len(fake.requests) != 0 {
		t.Errorf("a bad channel ID reached Discord: %v", fake.requests)
	}
}

func TestNewMessageNeedsTheBotToken(t *testing.T) {
	trigger := discord.NewMessage{}
	if err := trigger.ValidateConfig(channelConfig); !errors.Is(err, node.ErrInvalidConfig) || !strings.Contains(err.Error(), "DISCORD_BOT_TOKEN") {
		t.Errorf("save without a bot: got %v, want ErrInvalidConfig naming DISCORD_BOT_TOKEN", err)
	}
	if _, _, err := trigger.Poll(t.Context(), channelConfig, "99", node.Credentials{}); err == nil {
		t.Error("poll without a bot: want an error")
	}
}
