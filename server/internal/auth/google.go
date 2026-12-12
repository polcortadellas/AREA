package auth

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/polcortadellas/AREA/server/internal/db/sqlc"
)

var (
	ErrGoogleEmailNotVerified = errors.New("google e-mail not verified")
	ErrGoogleAccountConflict  = errors.New("e-mail already linked to another google account")
	errIncompleteIdentity     = errors.New("google identity without subject")
)

// GoogleIdentity is what a verified Google ID token says about the user.
type GoogleIdentity struct {
	Subject       string
	Email         string
	EmailVerified bool
}

// SignInWithGoogle returns a session for the account of a Google identity:
// the account already linked to its subject, else the account with its
// e-mail, which gets linked, else a new account. An e-mail Google has not
// verified is refused, so it can neither create nor take over an account.
func (s *Service) SignInWithGoogle(ctx context.Context, id GoogleIdentity) (string, time.Duration, error) {
	if !id.EmailVerified {
		return "", 0, ErrGoogleEmailNotVerified
	}
	if id.Subject == "" {
		return "", 0, errIncompleteIdentity
	}
	email, err := normalizeEmail(id.Email)
	if err != nil {
		return "", 0, err
	}

	userID, err := s.resolveGoogleUser(ctx, id.Subject, email)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		// A concurrent first sign-in created the account: use it.
		userID, err = s.resolveGoogleUser(ctx, id.Subject, email)
	}
	if err != nil {
		return "", 0, err
	}
	return s.tokens.Issue(userID)
}

func (s *Service) resolveGoogleUser(ctx context.Context, sub, email string) (uuid.UUID, error) {
	var userID uuid.UUID
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := sqlc.New(tx)
		user, err := q.GetUserByGoogleSub(ctx, sub)
		if err == nil {
			userID = user.ID
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("find user by google subject: %w", err)
		}

		user, err = q.GetUserByEmail(ctx, email)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			created, err := q.CreateGoogleUser(ctx, sqlc.CreateGoogleUserParams{Email: email, GoogleSub: sub})
			if err != nil {
				return fmt.Errorf("create google user: %w", err)
			}
			userID = created.ID
			return nil
		case err != nil:
			return fmt.Errorf("find user by email: %w", err)
		case user.GoogleSub != nil:
			return ErrGoogleAccountConflict
		}

		if user.EmailVerifiedAt == nil {
			if err := q.InvalidateEmailVerifications(ctx, user.ID); err != nil {
				return fmt.Errorf("invalidate confirmation links: %w", err)
			}
		}
		if err := q.LinkGoogleAccount(ctx, sqlc.LinkGoogleAccountParams{ID: user.ID, GoogleSub: sub}); err != nil {
			return fmt.Errorf("link google account: %w", err)
		}
		userID = user.ID
		return nil
	})
	return userID, err
}

// SetSession gives the web client the session cookie of a sign-in that ends
// with a redirect instead of a JSON body.
func (s *Service) SetSession(w http.ResponseWriter, token string, ttl time.Duration) {
	s.setSessionCookie(w, token, int(ttl.Seconds()))
}
