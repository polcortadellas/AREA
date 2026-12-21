package email_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/polcortadellas/AREA/server/internal/connectors/email"
	"github.com/polcortadellas/AREA/server/internal/node"
)

type sent struct {
	to, subject, body string
}

type fakeSender struct {
	calls []sent
	err   error
}

func (f *fakeSender) Send(_ context.Context, to, subject, body string) error {
	f.calls = append(f.calls, sent{to, subject, body})
	return f.err
}

func validConfig() node.Values {
	return node.Values{"to": "alice@example.com", "subject": "Hello", "body": "Hi Alice"}
}

func TestValidateConfigAcceptsAnAddressAndReferences(t *testing.T) {
	config := node.Values{
		"to":      "alice@example.com",
		"subject": "New issue: {{ trigger.title }}",
		"body":    "{{ trigger.url }}",
	}
	if err := (email.Send{}).ValidateConfig(config); err != nil {
		t.Fatalf("ValidateConfig: %v", err)
	}
}

func TestValidateConfigRejectsInvalidRecipients(t *testing.T) {
	tests := []struct {
		name string
		to   any
	}{
		{"missing", nil},
		{"empty", ""},
		{"not a string", 42.0},
		{"no at sign", "alice.example.com"},
		{"reference", "{{ trigger.email }}"},
		{"display name", "Alice <alice@example.com>"},
		{"angle brackets", "<alice@example.com>"},
		{"two addresses", "alice@example.com, bob@example.com"},
		{"surrounding spaces", " alice@example.com "},
		{"line break", "alice@example.com\r\nBcc: eve@example.com"},
		{"too long", strings.Repeat("a", 250) + "@example.com"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			config := validConfig()
			config["to"] = tt.to
			err := (email.Send{}).ValidateConfig(config)
			if !errors.Is(err, node.ErrInvalidConfig) {
				t.Fatalf("got %v, want ErrInvalidConfig", err)
			}
		})
	}
}

func TestValidateConfigRequiresSubjectAndBody(t *testing.T) {
	for _, key := range []string{"subject", "body"} {
		config := validConfig()
		delete(config, key)
		if err := (email.Send{}).ValidateConfig(config); !errors.Is(err, node.ErrInvalidConfig) {
			t.Errorf("without %s: got %v, want ErrInvalidConfig", key, err)
		}
	}
}

func TestCheckOwnerAllowsOnlyTheOwnersVerifiedAddress(t *testing.T) {
	tests := []struct {
		name    string
		to      string
		owner   string
		allowed bool
	}{
		{"own address", "alice@example.com", "alice@example.com", true},
		{"own address, other case", "Alice@Example.com", "alice@example.com", true},
		{"other address", "bob@example.com", "alice@example.com", false},
		{"unverified owner", "alice@example.com", "", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			config := validConfig()
			config["to"] = tt.to
			err := (email.Send{}).CheckOwner(config, node.Owner{VerifiedEmail: tt.owner})
			if tt.allowed && err != nil {
				t.Fatalf("got %v, want allowed", err)
			}
			if !tt.allowed && !errors.Is(err, node.ErrInvalidConfig) {
				t.Fatalf("got %v, want ErrInvalidConfig", err)
			}
		})
	}
}

func TestExecuteSendsTheEmail(t *testing.T) {
	sender := &fakeSender{}

	out, err := email.Send{Sender: sender}.Execute(context.Background(), validConfig(), node.Credentials{})

	if err != nil {
		t.Fatalf("Execute: %v", err)
	}
	if len(out) != 0 {
		t.Errorf("outputs = %v, want none", out)
	}
	want := []sent{{"alice@example.com", "Hello", "Hi Alice"}}
	if len(sender.calls) != 1 || sender.calls[0] != want[0] {
		t.Fatalf("sent %+v, want %+v", sender.calls, want)
	}
}

func TestExecuteKeepsTheSubjectOnOneLine(t *testing.T) {
	sender := &fakeSender{}
	inputs := validConfig()
	inputs["subject"] = "Bug:\r\nlogin\nfails\rnow"

	if _, err := (email.Send{Sender: sender}).Execute(context.Background(), inputs, node.Credentials{}); err != nil {
		t.Fatalf("Execute: %v", err)
	}
	if got := sender.calls[0].subject; got != "Bug: login fails now" {
		t.Errorf("subject = %q", got)
	}
}

func TestExecuteRefusesAnInvalidRecipient(t *testing.T) {
	sender := &fakeSender{}
	inputs := validConfig()
	inputs["to"] = "not an address"

	_, err := email.Send{Sender: sender}.Execute(context.Background(), inputs, node.Credentials{})

	if !errors.Is(err, node.ErrInvalidConfig) {
		t.Fatalf("got %v, want ErrInvalidConfig", err)
	}
	if len(sender.calls) != 0 {
		t.Errorf("sent %d e-mails, want none", len(sender.calls))
	}
}

func TestExecuteReturnsTheSenderError(t *testing.T) {
	smtpErr := errors.New("connection refused")
	sender := &fakeSender{err: smtpErr}

	_, err := email.Send{Sender: sender}.Execute(context.Background(), validConfig(), node.Credentials{})

	if !errors.Is(err, smtpErr) {
		t.Fatalf("got %v, want it to wrap %v", err, smtpErr)
	}
}

func TestExecuteWithoutSenderFails(t *testing.T) {
	if _, err := (email.Send{}).Execute(context.Background(), validConfig(), node.Credentials{}); err == nil {
		t.Fatal("Execute succeeded without a sender")
	}
}
