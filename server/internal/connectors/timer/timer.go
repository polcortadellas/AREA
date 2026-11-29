// Package timer is a connector with no account and no external API: its
// triggers fire on a schedule.
package timer

import "github.com/polcortadellas/AREA/server/internal/node"

var Service = node.Service{
	Name:        "timer",
	Description: "Starts workflows on a schedule; needs no account.",
}
