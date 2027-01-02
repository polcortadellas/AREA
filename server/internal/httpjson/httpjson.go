// Package httpjson writes JSON answers, so every handler reports errors in the
// same {"error": code} form.
package httpjson

import (
	"encoding/json"
	"net/http"
)

func Write(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func Error(w http.ResponseWriter, status int, code string) {
	Write(w, status, map[string]string{"error": code})
}
