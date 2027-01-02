// Package mail sends plain-text e-mail over SMTP, for account confirmation and
// for the email connector.
package mail

import (
	"cmp"
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"strings"
	"time"
)

type Sender interface {
	Send(ctx context.Context, to, subject, body string) error
}

const defaultTimeout = 10 * time.Second

type SMTP struct {
	Addr string
	From string
	// Username and Password are both set or both empty. Empty sends without a login.
	Username string
	Password string
	Timeout  time.Duration

	roots *x509.CertPool // nil uses the system ones, only tests set it
}

func FromEnv(getenv func(string) string) (SMTP, error) {
	s := SMTP{
		Addr: net.JoinHostPort(
			cmp.Or(getenv("SMTP_HOST"), "localhost"),
			cmp.Or(getenv("SMTP_PORT"), "1025"),
		),
		From:     cmp.Or(getenv("SMTP_FROM"), "AREA <no-reply@area.local>"),
		Username: getenv("SMTP_USERNAME"),
		Password: getenv("SMTP_PASSWORD"),
	}
	if s.Username != "" && s.Password == "" {
		return SMTP{}, errors.New("SMTP_USERNAME is set but SMTP_PASSWORD is missing")
	}
	if s.Username == "" && s.Password != "" {
		return SMTP{}, errors.New("SMTP_PASSWORD is set but SMTP_USERNAME is missing")
	}
	return s, nil
}

// Send bounds the whole SMTP exchange by Timeout, so a hung server cannot block the request.
func (s SMTP) Send(ctx context.Context, to, subject, body string) error {
	from, err := mail.ParseAddress(s.From)
	if err != nil {
		return fmt.Errorf("SMTP_FROM: %w", err)
	}
	msg, err := build(from.String(), to, subject, body, time.Now())
	if err != nil {
		return err
	}

	timeout := s.Timeout
	if timeout <= 0 {
		timeout = defaultTimeout
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	var d net.Dialer
	conn, err := d.DialContext(ctx, "tcp", s.Addr)
	if err != nil {
		return err
	}
	deadline, _ := ctx.Deadline()
	if err := conn.SetDeadline(deadline); err != nil {
		_ = conn.Close()
		return err
	}
	host, _, _ := net.SplitHostPort(s.Addr)
	c, err := smtp.NewClient(conn, host)
	if err != nil {
		_ = conn.Close()
		return err
	}
	defer func() { _ = c.Close() }()

	if ok, _ := c.Extension("STARTTLS"); ok {
		if err := c.StartTLS(&tls.Config{ServerName: host, MinVersion: tls.VersionTLS12, RootCAs: s.roots}); err != nil {
			return err
		}
	} else if s.Username != "" {
		// PlainAuth alone is not enough: it allows a login without TLS on localhost.
		return errors.New("the SMTP server does not offer STARTTLS, so the password was not sent")
	}
	if s.Username != "" {
		if err := c.Auth(smtp.PlainAuth("", s.Username, s.Password, host)); err != nil {
			return loginError(err)
		}
	}
	if err := c.Mail(from.Address); err != nil {
		return err
	}
	if err := c.Rcpt(to); err != nil {
		return err
	}
	w, err := c.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write(msg); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	return c.Quit()
}

// loginError leaves out the text of the server, which may repeat the password it received.
func loginError(err error) error {
	if reply, ok := errors.AsType[*textproto.Error](err); ok {
		return fmt.Errorf("SMTP login refused with code %d", reply.Code)
	}
	return errors.New("SMTP login failed: no valid answer from the server")
}

func build(from, to, subject, body string, date time.Time) ([]byte, error) {
	for _, h := range []string{from, to, subject} {
		if strings.ContainsAny(h, "\r\n") {
			return nil, errors.New("mail header contains a line break")
		}
	}
	var b strings.Builder
	fmt.Fprintf(&b, "From: %s\r\n", from)
	fmt.Fprintf(&b, "To: %s\r\n", to)
	fmt.Fprintf(&b, "Subject: %s\r\n", subject)
	fmt.Fprintf(&b, "Date: %s\r\n", date.Format(time.RFC1123Z))
	b.WriteString("MIME-Version: 1.0\r\n")
	b.WriteString("Content-Type: text/plain; charset=UTF-8\r\n\r\n")
	b.WriteString(strings.ReplaceAll(body, "\n", "\r\n"))
	return []byte(b.String()), nil
}
