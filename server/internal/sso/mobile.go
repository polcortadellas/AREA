package sso

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/polcortadellas/AREA/server/internal/auth"
	"github.com/polcortadellas/AREA/server/internal/httpjson"
)

const mobilePath = "/auth/google/mobile"

func (g *Google) handleMobileConfig(w http.ResponseWriter, _ *http.Request) {
	if g.androidVerifier == nil {
		httpjson.Error(w, http.StatusServiceUnavailable, errNotConfigured)
		return
	}
	httpjson.Write(w, http.StatusOK, map[string]string{"client_id": g.androidClientID})
}

// The nonce is the one the app sent to Google, so a token issued for another request is refused.
func (g *Google) handleMobileSignIn(w http.ResponseWriter, r *http.Request) {
	if g.androidVerifier == nil {
		httpjson.Error(w, http.StatusServiceUnavailable, errNotConfigured)
		return
	}
	var req struct {
		IDToken string `json:"id_token"`
		Nonce   string `json:"nonce"`
	}
	if !auth.DecodeJSON(w, r, &req) {
		return
	}
	if req.IDToken == "" || req.Nonce == "" {
		httpjson.Error(w, http.StatusBadRequest, "invalid_body")
		return
	}
	identity, err := verifiedIdentity(r.Context(), g.androidVerifier, req.IDToken, req.Nonce)
	if err != nil {
		slog.Warn("sso: mobile google sign-in refused", "err", err)
		httpjson.Error(w, http.StatusUnauthorized, errInvalidIDToken)
		return
	}
	token, ttl, err := g.sessions.SignInWithGoogle(r.Context(), identity)
	switch {
	case errors.Is(err, auth.ErrGoogleEmailNotVerified):
		httpjson.Error(w, http.StatusConflict, errUnverified)
	case errors.Is(err, auth.ErrGoogleAccountConflict):
		httpjson.Error(w, http.StatusConflict, errFailed)
	case err != nil:
		slog.Error("sso: mobile google sign-in", "err", err)
		httpjson.Error(w, http.StatusInternalServerError, "internal_error")
	default:
		g.sessions.WriteToken(w, token, ttl)
	}
}
