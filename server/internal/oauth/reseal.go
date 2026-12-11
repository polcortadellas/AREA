package oauth

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/polcortadellas/AREA/server/internal/db/sqlc"
)

type ResealReport struct {
	Resealed   int
	Plaintext  int
	Current    int
	Unreadable int
}

func (r ResealReport) add(o ResealReport) ResealReport {
	return ResealReport{
		Resealed:   r.Resealed + o.Resealed,
		Plaintext:  r.Plaintext + o.Plaintext,
		Current:    r.Current + o.Current,
		Unreadable: r.Unreadable + o.Unreadable,
	}
}

func (r ResealReport) changed() bool { return r.Resealed+r.Plaintext > 0 }

// One transaction per row, so the server keeps running during a rotation.
func (s *Service) Reseal(ctx context.Context) (ResealReport, error) {
	var total ResealReport
	after := uuid.Nil
	for {
		id, rep, err := s.resealNext(ctx, after)
		if errors.Is(err, pgx.ErrNoRows) {
			return total, nil
		}
		if err != nil {
			return total, fmt.Errorf("reseal: %w", err)
		}
		total, after = total.add(rep), id
	}
}

func (s *Service) resealNext(ctx context.Context, after uuid.UUID) (uuid.UUID, ResealReport, error) {
	var id uuid.UUID
	var rep ResealReport
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		row, err := q.LockNextUserService(ctx, after)
		if err != nil {
			return err
		}
		id = row.ID
		access, accessRep := s.resealToken(row, accessToken, row.AccessTokenEnc)
		refresh, refreshRep := s.resealToken(row, refreshToken, row.RefreshTokenEnc)
		rep = accessRep.add(refreshRep)
		if !rep.changed() {
			return nil
		}
		return q.UpdateUserServiceTokens(ctx, sqlc.UpdateUserServiceTokensParams{
			ID: row.ID, AccessTokenEnc: access, RefreshTokenEnc: refresh, ExpiresAt: row.ExpiresAt,
		})
	})
	return id, rep, err
}

func (s *Service) resealToken(row sqlc.UserService, kind string, stored []byte) ([]byte, ResealReport) {
	if stored == nil {
		return nil, ResealReport{}
	}
	ad := tokenAD(row.UserID, row.Service, kind)
	if isPlaintextToken(stored) {
		return s.keys.Seal(stored, ad), ResealReport{Plaintext: 1}
	}
	plain, current, err := s.keys.Open(stored, ad)
	switch {
	case err != nil:
		slog.Warn("reseal: token left as it is", "service", row.Service, "user", row.UserID, "token", kind, "err", err)
		return stored, ResealReport{Unreadable: 1}
	case current:
		return stored, ResealReport{Current: 1}
	default:
		return s.keys.Seal(plain, ad), ResealReport{Resealed: 1}
	}
}

// Sealed and altered values hold bytes outside printable ASCII, so they are never taken for plaintext.
func isPlaintextToken(b []byte) bool {
	for _, c := range b {
		if c < 0x21 || c > 0x7e {
			return false
		}
	}
	return len(b) > 0
}
