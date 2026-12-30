package mail

import (
	"bufio"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"fmt"
	"net"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestBuild(t *testing.T) {
	msg, err := build("AREA <no-reply@area.local>", "user@example.com", "Hello", "line 1\nline 2", time.Unix(0, 0))
	if err != nil {
		t.Fatal(err)
	}
	s := string(msg)
	for _, want := range []string{"To: user@example.com\r\n", "Subject: Hello\r\n", "\r\n\r\nline 1\r\nline 2"} {
		if !strings.Contains(s, want) {
			t.Errorf("message missing %q:\n%s", want, s)
		}
	}
}

func TestSendTimesOutOnHungServer(t *testing.T) {
	var lc net.ListenConfig
	ln, err := lc.Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		conn, err := ln.Accept()
		if err == nil {
			<-t.Context().Done()
			_ = conn.Close()
		}
	}()

	s := SMTP{Addr: ln.Addr().String(), From: "a@b.c", Timeout: 200 * time.Millisecond}
	start := time.Now()
	if err := s.Send(t.Context(), "user@example.com", "s", "b"); err == nil {
		t.Fatal("expected timeout error")
	}
	if elapsed := time.Since(start); elapsed > 2*time.Second {
		t.Fatalf("Send blocked for %v", elapsed)
	}
}

func TestBuildRejectsHeaderInjection(t *testing.T) {
	if _, err := build("a@b.c", "victim@example.com\r\nBcc: x@evil.com", "s", "b", time.Now()); err == nil {
		t.Fatal("expected error")
	}
}

const (
	testUser     = "area"
	testPassword = "not-a-real-one"
)

// smtpServer accepts one connection and records what it receives. It repeats
// refused logins in its answer, as a badly made server could do.
type smtpServer struct {
	addr  string
	roots *x509.CertPool
	done  chan struct{}

	plain  []string // lines received before TLS
	secure []string // lines received after TLS
}

func startSMTP(t *testing.T, offerTLS bool) *smtpServer {
	t.Helper()
	// Only for its certificate, valid for 127.0.0.1.
	web := httptest.NewTLSServer(nil)
	t.Cleanup(web.Close)
	roots := x509.NewCertPool()
	roots.AddCert(web.Certificate())

	var lc net.ListenConfig
	ln, err := lc.Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ln.Close() })

	s := &smtpServer{addr: ln.Addr().String(), roots: roots, done: make(chan struct{})}
	go func() {
		defer close(s.done)
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		s.serve(conn, offerTLS, &tls.Config{Certificates: web.TLS.Certificates})
	}()
	return s
}

func (s *smtpServer) serve(conn net.Conn, offerTLS bool, config *tls.Config) {
	good := base64.StdEncoding.EncodeToString([]byte("\x00" + testUser + "\x00" + testPassword))
	received := &s.plain
	r := bufio.NewReader(conn)
	reply := func(line string) { fmt.Fprintf(conn, "%s\r\n", line) }
	reply("220 test")
	inData := false
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			return
		}
		line = strings.TrimRight(line, "\r\n")
		*received = append(*received, line)
		switch verb, _, _ := strings.Cut(line, " "); {
		case inData:
			if line == "." {
				inData = false
				reply("250 ok")
			}
		case verb == "EHLO":
			reply("250-test")
			if offerTLS && received == &s.plain {
				reply("250-STARTTLS")
			}
			reply("250 AUTH PLAIN")
		case verb == "STARTTLS":
			reply("220 go")
			conn = tls.Server(conn, config)
			r = bufio.NewReader(conn)
			received = &s.secure
		case verb == "AUTH" && line != "AUTH PLAIN "+good:
			reply("535 refused: " + line)
		case verb == "AUTH":
			reply("235 ok")
		case verb == "DATA":
			inData = true
			reply("354 go")
		case verb == "QUIT":
			reply("221 bye")
			return
		default:
			reply("250 ok")
		}
	}
}

func TestSendLogin(t *testing.T) {
	const wrong = "a-wrong-one"
	for name, tc := range map[string]struct {
		username, password string
		offerTLS           bool
		wantErr            string
	}{
		"no username, no TLS":  {},
		"no username, TLS":     {offerTLS: true},
		"username and TLS":     {username: testUser, password: testPassword, offerTLS: true},
		"username without TLS": {username: testUser, password: testPassword, wantErr: "does not offer STARTTLS"},
		"wrong password":       {username: testUser, password: wrong, offerTLS: true, wantErr: "refused with code 535"},
	} {
		t.Run(name, func(t *testing.T) {
			srv := startSMTP(t, tc.offerTLS)
			err := SMTP{
				Addr: srv.addr, From: "a@b.c", Username: tc.username, Password: tc.password,
				Timeout: 5 * time.Second, roots: srv.roots,
			}.Send(t.Context(), "user@example.com", "s", "the body")
			<-srv.done

			plain, all := strings.Join(srv.plain, "\n"), strings.Join(slices.Concat(srv.plain, srv.secure), "\n")
			if strings.Contains(plain, "AUTH") {
				t.Errorf("login sent in clear text:\n%s", plain)
			}
			if got, want := strings.Contains(all, "AUTH"), tc.username != "" && tc.offerTLS; got != want {
				t.Errorf("login sent = %v, want %v", got, want)
			}
			if got, want := strings.Contains(all, "the body"), tc.wantErr == ""; got != want {
				t.Errorf("message sent = %v, want %v", got, want)
			}
			if tc.wantErr == "" {
				if err != nil {
					t.Fatal(err)
				}
				return
			}
			if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("err = %v, want it to contain %q", err, tc.wantErr)
			}
			encoded := base64.StdEncoding.EncodeToString([]byte("\x00" + tc.username + "\x00" + tc.password))
			if strings.Contains(err.Error(), tc.password) || strings.Contains(err.Error(), encoded) {
				t.Errorf("the error shows the password: %v", err)
			}
		})
	}
}

func TestFromEnv(t *testing.T) {
	for name, tc := range map[string]struct {
		env     map[string]string
		want    SMTP
		wantErr string
	}{
		"defaults": {
			want: SMTP{Addr: "localhost:1025", From: "AREA <no-reply@area.local>"},
		},
		"provider": {
			env: map[string]string{
				"SMTP_HOST": "smtp.example.com", "SMTP_PORT": "587", "SMTP_FROM": "a@b.c",
				"SMTP_USERNAME": testUser, "SMTP_PASSWORD": testPassword,
			},
			want: SMTP{Addr: "smtp.example.com:587", From: "a@b.c", Username: testUser, Password: testPassword},
		},
		"no password": {
			env:     map[string]string{"SMTP_USERNAME": testUser},
			wantErr: "SMTP_PASSWORD is missing",
		},
		"no username": {
			env:     map[string]string{"SMTP_PASSWORD": testPassword},
			wantErr: "SMTP_USERNAME is missing",
		},
	} {
		t.Run(name, func(t *testing.T) {
			got, err := FromEnv(func(key string) string { return tc.env[key] })
			if tc.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), tc.wantErr) || strings.Contains(err.Error(), testPassword) {
					t.Fatalf("err = %v, want %q without the password", err, tc.wantErr)
				}
				return
			}
			if err != nil || got != tc.want {
				t.Fatalf("got %v, %v", got.Addr, err)
			}
		})
	}
}
