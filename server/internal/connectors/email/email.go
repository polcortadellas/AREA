// Package email sends from the server's own SMTP account, so it needs no OAuth2.
package email

import "github.com/polcortadellas/AREA/server/internal/node"

var Service = node.Service{
	Name:        "email",
	Description: "Sends e-mails from the AREA server's address.",
}
