// Package api embeds the OpenAPI contract, so the binary serves the same file
// the clients are generated from.
package api

import _ "embed"

//go:embed openapi.yaml
var Spec []byte
