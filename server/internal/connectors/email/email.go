// Package email sends e-mails from the server's own SMTP account, so the
// service does not use OAuth2.
package email

import "github.com/polcortadellas/AREA/server/internal/node"

var Service = node.Service{
	Name:        "email",
	Description: "Sends e-mails from the AREA server's address.",
}
