package oauth

import (
	"bytes"
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/polcortadellas/AREA/server/internal/db/sqlc"
)

func (e *testEnv) setTokens(t *testing.T, r sqlc.UserService, access, refresh []byte) {
	t.Helper()
	err := sqlc.New(e.pool).UpdateUserServiceTokens(context.Background(), sqlc.UpdateUserServiceTokensParams{
		ID: r.ID, AccessTokenEnc: access, RefreshTokenEnc: refresh, ExpiresAt: r.ExpiresAt,
	})
	if err != nil {
		t.Fatal(err)
	}
}

func flipLastByte(b []byte) []byte {
	out := bytes.Clone(b)
	out[len(out)-1] ^= 0x01
	return out
}

func TestAlteredTokenIsNeverUsed(t *testing.T) {
	e := setup(t)
	e.fake.allowRefresh("rt-seed")
	e.seed(t, e.user, "github", "valid", "", nil)
	e.seed(t, e.user, "google", "expired", "rt-seed", at(-time.Minute))
	gh, gg := e.row(t, e.user, "github"), e.row(t, e.user, "google")
	e.setTokens(t, gh, flipLastByte(gh.AccessTokenEnc), nil)
	e.setTokens(t, gg, gg.AccessTokenEnc, flipLastByte(gg.RefreshTokenEnc))

	_, accessErr := e.svc.Credentials(context.Background(), e.user, "github")
	_, refreshErr := e.svc.Credentials(context.Background(), e.user, "google")

	if !errors.Is(accessErr, ErrTokenUnreadable) || !errors.Is(refreshErr, ErrTokenUnreadable) {
		t.Errorf("altered access: %v, altered refresh: %v; want ErrTokenUnreadable", accessErr, refreshErr)
	}
	if n := e.fake.refreshes(); n != 0 {
		t.Errorf("%d refreshes with an altered refresh token, want 0", n)
	}
}

func TestTokenCopiedToAnotherUserIsRejected(t *testing.T) {
	e := setup(t)
	other, _ := e.newUser(t, "other@example.com")
	e.seed(t, e.user, "github", "owner-token", "", nil)
	e.seedRaw(t, other, "github", e.row(t, e.user, "github").AccessTokenEnc, nil, nil)

	_, err := e.svc.Credentials(context.Background(), other, "github")

	if !errors.Is(err, ErrTokenUnreadable) {
		t.Errorf("copied token: %v, want ErrTokenUnreadable", err)
	}
}

func TestResealRotatesKeyAndMigratesPlaintext(t *testing.T) {
	e := setup(t)
	legacy, _ := e.newUser(t, "legacy@example.com")
	tampered, _ := e.newUser(t, "tampered@example.com")
	oldSvc := e.withKeys(testKeyring(t, 1, 0))
	rotating := e.withKeys(testKeyring(t, 2, 1))

	e.seedRaw(t, e.user, "github",
		oldSvc.sealToken(e.user, "github", accessToken, "gho_old"),
		oldSvc.sealToken(e.user, "github", refreshToken, "ghr_old"), nil)
	e.seedRaw(t, e.user, "google", rotating.sealToken(e.user, "google", accessToken, "ya29.current"), nil, nil)
	e.seedRaw(t, legacy, "github", []byte("gho_plaintext"), []byte("ghr_plaintext"), nil)
	e.seedRaw(t, tampered, "github", flipLastByte(oldSvc.sealToken(tampered, "github", accessToken, "gho_x")), nil, nil)

	rep, err := rotating.Reseal(context.Background())

	if want := (ResealReport{Resealed: 2, Plaintext: 2, Current: 1, Unreadable: 1}); err != nil || rep != want {
		t.Fatalf("Reseal = %+v, %v; want %+v", rep, err, want)
	}
	newOnly := e.withKeys(testKeyring(t, 2, 0))
	for _, c := range []struct {
		user uuid.UUID
		want string
	}{{e.user, "gho_old"}, {legacy, "gho_plaintext"}} {
		got, err := newOnly.Credentials(context.Background(), c.user, "github")
		if err != nil || got.AccessToken != c.want {
			t.Errorf("after rotation: %q, %v; want %q", got.AccessToken, err, c.want)
		}
	}
	if _, err := newOnly.Credentials(context.Background(), tampered, "github"); !errors.Is(err, ErrTokenUnreadable) {
		t.Errorf("tampered after rotation: %v, want ErrTokenUnreadable", err)
	}
	if bytes.Contains(e.row(t, legacy, "github").AccessTokenEnc, []byte("gho_plaintext")) {
		t.Error("plaintext row still in clear")
	}

	again, err := newOnly.Reseal(context.Background())
	if want := (ResealReport{Current: 5, Unreadable: 1}); err != nil || again != want {
		t.Errorf("second Reseal = %+v, %v; want %+v", again, err, want)
	}
}
