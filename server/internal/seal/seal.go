// Package seal encrypts stored secrets with AES-256-GCM (SEC-CRYPTO). Layout:
// format (1 byte) | key ID (4) | nonce (12) | ciphertext | tag (16).
package seal

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
)

const (
	KeySize = 32

	formatV1   byte = 1
	keyIDSize       = 4
	headerSize      = 1 + keyIDSize
	nonceSize       = 12
	tagSize         = 16

	EnvKey    = "TOKEN_ENCRYPTION_KEY"
	EnvOldKey = "TOKEN_ENCRYPTION_OLD_KEY"
)

var (
	ErrMalformed  = errors.New("not a sealed value")
	ErrUnknownKey = errors.New("sealed with a key that is not configured")
	ErrAuthFailed = errors.New("authentication failed: the value was altered or belongs to another row")
)

type keyID [keyIDSize]byte

type key struct {
	id   keyID
	aead cipher.AEAD
}

type Keyring struct {
	current key
	old     *key
}

func newKey(raw []byte) (key, error) {
	if len(raw) != KeySize {
		return key{}, fmt.Errorf("key is %d bytes, want %d", len(raw), KeySize)
	}
	block, err := aes.NewCipher(raw)
	if err != nil {
		return key{}, err
	}
	aead, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return key{}, err
	}
	sum := sha256.Sum256(append([]byte("area token key id\x00"), raw...))
	var id keyID
	copy(id[:], sum[:])
	return key{id: id, aead: aead}, nil
}

func New(current, old []byte) (*Keyring, error) {
	cur, err := newKey(current)
	if err != nil {
		return nil, fmt.Errorf("current key: %w", err)
	}
	k := &Keyring{current: cur}
	if old == nil || bytes.Equal(old, current) {
		return k, nil
	}
	o, err := newKey(old)
	if err != nil {
		return nil, fmt.Errorf("old key: %w", err)
	}
	k.old = &o
	return k, nil
}

func FromEnv(getenv func(string) string) (*Keyring, error) {
	current, err := parseKey(EnvKey, getenv(EnvKey))
	if err != nil {
		return nil, err
	}
	if current == nil {
		return nil, fmt.Errorf("%s is not set (generate one with: openssl rand -base64 32)", EnvKey)
	}
	old, err := parseKey(EnvOldKey, getenv(EnvOldKey))
	if err != nil {
		return nil, err
	}
	return New(current, old)
}

func parseKey(name, v string) ([]byte, error) {
	v = strings.TrimSpace(v)
	if v == "" {
		return nil, nil
	}
	raw, err := base64.StdEncoding.DecodeString(v)
	if err != nil || len(raw) != KeySize {
		return nil, fmt.Errorf("%s must be %d bytes in base64 (openssl rand -base64 32)", name, KeySize)
	}
	return raw, nil
}

func (k *Keyring) KeyID() string { return hex.EncodeToString(k.current.id[:]) }

func (k *Keyring) HasOldKey() bool { return k.old != nil }

func (k *Keyring) Seal(plaintext, ad []byte) []byte {
	out := make([]byte, headerSize, headerSize+nonceSize+len(plaintext)+tagSize)
	out[0] = formatV1
	copy(out[1:headerSize], k.current.id[:])
	return k.current.aead.Seal(out, nil, plaintext, ad) //nolint:gosec // NewGCMWithRandomNonce draws the nonce; it must be nil here

}

func (k *Keyring) Open(sealed, ad []byte) (plaintext []byte, current bool, err error) {
	if len(sealed) < headerSize+nonceSize+tagSize || sealed[0] != formatV1 {
		return nil, false, ErrMalformed
	}
	var id keyID
	copy(id[:], sealed[1:headerSize])
	var aead cipher.AEAD
	switch {
	case id == k.current.id:
		aead, current = k.current.aead, true
	case k.old != nil && id == k.old.id:
		aead = k.old.aead
	default:
		return nil, false, ErrUnknownKey
	}
	plaintext, err = aead.Open(nil, nil, sealed[headerSize:], ad)
	if err != nil {
		return nil, false, ErrAuthFailed
	}
	return plaintext, current, nil
}
