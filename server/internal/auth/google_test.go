package auth

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/polcortadellas/AREA/server/internal/db/dbtest"
	"github.com/polcortadellas/AREA/server/internal/db/sqlc"
)

type googleEnv struct {
	svc  *Service
	q    *sqlc.Queries
	mail *fakeMailer
}

func newGoogleEnv(t *testing.T) *googleEnv {
	t.Helper()
	pool := dbtest.Pool(t)
	mail := &fakeMailer{}
	svc, err := NewService(pool, newTestTokens(t), mail, "http://web.test")
	if err != nil {
		t.Fatal(err)
	}
	return &googleEnv{svc: svc, q: sqlc.New(pool), mail: mail}
}

func (e *googleEnv) signIn(t *testing.T, id GoogleIdentity) (uuid.UUID, error) {
	t.Helper()
	token, _, err := e.svc.SignInWithGoogle(context.Background(), id)
	if err != nil {
		return uuid.Nil, err
	}
	userID, err := e.svc.tokens.Parse(token)
	if err != nil {
		t.Fatalf("session token does not parse: %v", err)
	}
	return userID, nil
}

func (e *googleEnv) user(t *testing.T, email string) sqlc.User {
	t.Helper()
	u, err := e.q.GetUserByEmail(context.Background(), email)
	if err != nil {
		t.Fatalf("user %s: %v", email, err)
	}
	return u
}

func (e *googleEnv) userCount(t *testing.T) int {
	t.Helper()
	var n int
	if err := e.svc.pool.QueryRow(context.Background(), "SELECT count(*) FROM users").Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func verified(sub, email string) GoogleIdentity {
	return GoogleIdentity{Subject: sub, Email: email, EmailVerified: true}
}

func TestGoogleSignInCreatesVerifiedAccount(t *testing.T) {
	e := newGoogleEnv(t)

	id, err := e.signIn(t, verified("sub-1", "New.User@Example.com"))
	if err != nil {
		t.Fatal(err)
	}

	u := e.user(t, "new.user@example.com")
	if u.ID != id {
		t.Errorf("session is for %s, account is %s", id, u.ID)
	}
	if u.GoogleSub == nil || *u.GoogleSub != "sub-1" {
		t.Errorf("google_sub = %v, want sub-1", u.GoogleSub)
	}
	if u.EmailVerifiedAt == nil {
		t.Error("account created from a verified Google e-mail is not verified")
	}
	if u.PasswordHash != nil {
		t.Error("account created from Google has a password")
	}
}

func TestGoogleSignInFindsAccountBySubject(t *testing.T) {
	e := newGoogleEnv(t)
	first, err := e.signIn(t, verified("sub-1", "old@example.com"))
	if err != nil {
		t.Fatal(err)
	}

	// The address changed at Google: same subject, so same account.
	second, err := e.signIn(t, verified("sub-1", "new@example.com"))
	if err != nil {
		t.Fatal(err)
	}

	if first != second {
		t.Errorf("second sign-in used account %s, want %s", second, first)
	}
	if n := e.userCount(t); n != 1 {
		t.Errorf("%d accounts, want 1", n)
	}
}

func TestGoogleSignInLinksVerifiedLocalAccount(t *testing.T) {
	e := newGoogleEnv(t)
	if err := e.svc.Register(context.Background(), "owner@example.com", "long-enough"); err != nil {
		t.Fatal(err)
	}
	if _, _, err := e.svc.VerifyEmail(context.Background(), e.mail.lastToken(t)); err != nil {
		t.Fatal(err)
	}
	local := e.user(t, "owner@example.com")

	id, err := e.signIn(t, verified("sub-1", "owner@example.com"))
	if err != nil {
		t.Fatal(err)
	}

	u := e.user(t, "owner@example.com")
	if id != local.ID {
		t.Errorf("signed in as %s, want the local account %s", id, local.ID)
	}
	if u.GoogleSub == nil || *u.GoogleSub != "sub-1" {
		t.Errorf("google_sub = %v, want sub-1", u.GoogleSub)
	}
	if u.PasswordHash == nil {
		t.Error("the owner's password was dropped")
	}
	if _, _, err := e.svc.Login(context.Background(), "owner@example.com", "long-enough"); err != nil {
		t.Errorf("password login after linking: %v", err)
	}
}

// Someone may register a victim's address before the victim signs in with
// Google. Linking must not let that password into the victim's account.
func TestGoogleSignInTakesOverUnconfirmedAccount(t *testing.T) {
	e := newGoogleEnv(t)
	if err := e.svc.Register(context.Background(), "victim@example.com", "attacker-pass"); err != nil {
		t.Fatal(err)
	}
	pendingLink := e.mail.lastToken(t)

	id, err := e.signIn(t, verified("sub-victim", "victim@example.com"))
	if err != nil {
		t.Fatal(err)
	}

	u := e.user(t, "victim@example.com")
	if u.ID != id || u.EmailVerifiedAt == nil {
		t.Errorf("account %s verified=%v, want %s verified", u.ID, u.EmailVerifiedAt != nil, id)
	}
	if u.PasswordHash != nil {
		t.Error("the password set before Google confirmed the address was kept")
	}
	if _, _, err := e.svc.Login(context.Background(), "victim@example.com", "attacker-pass"); !errors.Is(err, ErrInvalidCredentials) {
		t.Errorf("login with the earlier password: err = %v, want ErrInvalidCredentials", err)
	}
	if _, _, err := e.svc.VerifyEmail(context.Background(), pendingLink); !errors.Is(err, ErrInvalidVerifyToken) {
		t.Errorf("earlier confirmation link: err = %v, want ErrInvalidVerifyToken", err)
	}
}

func TestGoogleSignInRefusesUnverifiedEmail(t *testing.T) {
	e := newGoogleEnv(t)
	if err := e.svc.Register(context.Background(), "owner@example.com", "long-enough"); err != nil {
		t.Fatal(err)
	}

	cases := map[string]string{"new address": "nobody@example.com", "existing account": "owner@example.com"}
	for name, email := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := e.signIn(t, GoogleIdentity{Subject: "sub-" + name, Email: email})
			if !errors.Is(err, ErrGoogleEmailNotVerified) {
				t.Fatalf("err = %v, want ErrGoogleEmailNotVerified", err)
			}
		})
	}
	if n := e.userCount(t); n != 1 {
		t.Errorf("%d accounts, want only the local one", n)
	}
	if u := e.user(t, "owner@example.com"); u.GoogleSub != nil {
		t.Errorf("local account linked to %s", *u.GoogleSub)
	}
}

func TestGoogleSignInRefusesSecondGoogleAccountOnSameEmail(t *testing.T) {
	e := newGoogleEnv(t)
	if _, err := e.signIn(t, verified("sub-1", "shared@example.com")); err != nil {
		t.Fatal(err)
	}

	_, err := e.signIn(t, verified("sub-2", "shared@example.com"))

	if !errors.Is(err, ErrGoogleAccountConflict) {
		t.Fatalf("err = %v, want ErrGoogleAccountConflict", err)
	}
	if u := e.user(t, "shared@example.com"); *u.GoogleSub != "sub-1" {
		t.Errorf("google_sub changed to %s", *u.GoogleSub)
	}
}

func TestGoogleSignInRejectsIncompleteIdentity(t *testing.T) {
	e := newGoogleEnv(t)
	cases := map[string]GoogleIdentity{
		"no subject": verified("", "a@example.com"),
		"bad e-mail": verified("sub-1", "not-an-email"),
	}
	for name, id := range cases {
		t.Run(name, func(t *testing.T) {
			if _, err := e.signIn(t, id); err == nil {
				t.Fatal("signed in")
			}
		})
	}
	if n := e.userCount(t); n != 0 {
		t.Errorf("%d accounts created", n)
	}
}
