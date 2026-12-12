package seal

import (
	"bytes"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
)

const token = "gho_example"

var ad = []byte("user_services|row-1|github|access")

func testKey(b byte) []byte { return bytes.Repeat([]byte{b}, KeySize) }

func mustKeyring(t *testing.T, current, old []byte) *Keyring {
	t.Helper()
	k, err := New(current, old)
	if err != nil {
		t.Fatal(err)
	}
	return k
}

func TestRoundTrip(t *testing.T) {
	k := mustKeyring(t, testKey(1), nil)

	sealed := k.Seal([]byte(token), ad)
	got, current, err := k.Open(sealed, ad)

	if err != nil || string(got) != token || !current {
		t.Fatalf("Open = %q, current %v, %v", got, current, err)
	}
	if bytes.Contains(sealed, []byte(token)) {
		t.Error("sealed value contains the plaintext")
	}
	if len(sealed) != headerSize+nonceSize+len(token)+tagSize {
		t.Errorf("sealed length %d", len(sealed))
	}
}

func TestEachSealUsesAFreshNonce(t *testing.T) {
	k := mustKeyring(t, testKey(1), nil)

	a, b := k.Seal([]byte(token), ad), k.Seal([]byte(token), ad)

	if bytes.Equal(a[headerSize:headerSize+nonceSize], b[headerSize:headerSize+nonceSize]) {
		t.Error("two seals share a nonce")
	}
}

func TestAnyChangedByteIsRejected(t *testing.T) {
	k := mustKeyring(t, testKey(1), nil)
	sealed := k.Seal([]byte(token), ad)

	for i := range sealed {
		altered := bytes.Clone(sealed)
		altered[i] ^= 0x01
		if got, _, err := k.Open(altered, ad); err == nil {
			t.Fatalf("byte %d changed: opened as %q", i, got)
		}
	}
}

func TestOpenErrors(t *testing.T) {
	k := mustKeyring(t, testKey(1), nil)
	other := mustKeyring(t, testKey(2), nil)
	sealed := k.Seal([]byte(token), ad)

	cases := []struct {
		name   string
		sealed []byte
		ad     []byte
		want   error
	}{
		{"wrong key", other.Seal([]byte(token), ad), ad, ErrUnknownKey},
		{"other row", sealed, []byte("user_services|row-2|github|access"), ErrAuthFailed},
		{"other column", sealed, []byte("user_services|row-1|github|refresh"), ErrAuthFailed},
		{"plaintext", []byte("gho_0123456789abcdefghijklmnopqrstuvwxyz"), ad, ErrMalformed},
		{"truncated", sealed[:headerSize+nonceSize], ad, ErrMalformed},
		{"empty", nil, ad, ErrMalformed},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if _, _, err := k.Open(c.sealed, c.ad); !errors.Is(err, c.want) {
				t.Errorf("err = %v, want %v", err, c.want)
			}
		})
	}
}

func TestRotation(t *testing.T) {
	sealedOld := mustKeyring(t, testKey(1), nil).Seal([]byte(token), ad)
	rotating := mustKeyring(t, testKey(2), testKey(1))

	got, current, err := rotating.Open(sealedOld, ad)
	if err != nil || string(got) != token || current {
		t.Fatalf("old value: %q, current %v, %v", got, current, err)
	}
	resealed := rotating.Seal(got, ad)

	newOnly := mustKeyring(t, testKey(2), nil)
	if got, current, err := newOnly.Open(resealed, ad); err != nil || string(got) != token || !current {
		t.Errorf("resealed: %q, current %v, %v", got, current, err)
	}
	if _, _, err := newOnly.Open(sealedOld, ad); !errors.Is(err, ErrUnknownKey) {
		t.Errorf("old value without the old key: %v, want ErrUnknownKey", err)
	}
}

func TestFromEnv(t *testing.T) {
	good := base64.StdEncoding.EncodeToString(testKey(1))
	other := base64.StdEncoding.EncodeToString(testKey(2))
	short := base64.StdEncoding.EncodeToString(testKey(1)[:16])

	cases := []struct {
		name, key, old string
		wantErr        string
		wantOld        bool
	}{
		{name: "current only", key: good},
		{name: "with old key", key: good, old: other, wantOld: true},
		{name: "old equals current", key: good, old: good},
		{name: "missing", wantErr: EnvKey + " is not set"},
		{name: "not base64", key: "change-me", wantErr: EnvKey + " must be 32 bytes"},
		{name: "too short", key: short, wantErr: EnvKey + " must be 32 bytes"},
		{name: "bad old key", key: good, old: short, wantErr: EnvOldKey + " must be 32 bytes"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			env := map[string]string{EnvKey: c.key, EnvOldKey: c.old}
			k, err := FromEnv(func(name string) string { return env[name] })
			if c.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), c.wantErr) {
					t.Fatalf("err = %v, want %q", err, c.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if k.HasOldKey() != c.wantOld || len(k.KeyID()) != 2*keyIDSize {
				t.Errorf("HasOldKey %v, KeyID %q", k.HasOldKey(), k.KeyID())
			}
		})
	}
}
