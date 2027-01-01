// Package connectors is the only list of the services and nodes AREA offers.
// Each service has its own package below this one.
package connectors

import (
	"os"

	"github.com/polcortadellas/AREA/server/internal/connectors/discord"
	"github.com/polcortadellas/AREA/server/internal/connectors/dummy"
	"github.com/polcortadellas/AREA/server/internal/connectors/email"
	"github.com/polcortadellas/AREA/server/internal/connectors/github"
	"github.com/polcortadellas/AREA/server/internal/connectors/google"
	"github.com/polcortadellas/AREA/server/internal/connectors/notion"
	"github.com/polcortadellas/AREA/server/internal/connectors/openweather"
	"github.com/polcortadellas/AREA/server/internal/connectors/spotify"
	"github.com/polcortadellas/AREA/server/internal/connectors/timer"
	"github.com/polcortadellas/AREA/server/internal/mail"
	"github.com/polcortadellas/AREA/server/internal/node"
)

// A nil mailer is fine where reactions are never executed.
func Register(r *node.Registry, mailer mail.Sender) {
	if os.Getenv("DUMMY_SERVICE") == "true" {
		RegisterDummy(r)
	}

	r.RegisterService(discord.Service)
	r.RegisterTrigger(discord.NewMessage{Token: os.Getenv("DISCORD_BOT_TOKEN")})
	r.RegisterReaction(discord.SendMessage{})
	r.RegisterReaction(discord.CreateForumThread{})

	r.RegisterService(github.Service)
	r.RegisterTrigger(github.NewIssue{})
	r.RegisterTrigger(github.NewPR{})
	r.RegisterTrigger(github.IssueAssigned{})
	r.RegisterTrigger(github.ReviewRequested{})
	r.RegisterTrigger(github.PRMerged{})
	r.RegisterTrigger(github.CIFailed{})
	r.RegisterReaction(github.CreateComment{})
	r.RegisterReaction(github.CreateIssue{})
	r.RegisterReaction(github.OpenIssuesSummary{})

	r.RegisterService(google.Service)
	r.RegisterTrigger(google.NewGmail{})
	r.RegisterReaction(google.SendGmail{})
	r.RegisterReaction(google.CreateDriveFile{})

	r.RegisterService(spotify.Service)
	r.RegisterTrigger(spotify.NewSavedTrack{})
	r.RegisterReaction(spotify.AddToPlaylist{})

	r.RegisterService(notion.Service)
	r.RegisterTrigger(notion.NewPage{})
	r.RegisterReaction(notion.CreatePage{})

	weatherKey := os.Getenv("OPENWEATHER_API_KEY")
	r.RegisterService(openweather.Service)
	r.RegisterTrigger(openweather.TemperatureAbove{Key: weatherKey})
	r.RegisterTrigger(openweather.RainForecast{Key: weatherKey})

	r.RegisterService(timer.Service)
	r.RegisterTrigger(timer.EveryInterval{})
	r.RegisterTrigger(timer.EveryDay{})

	r.RegisterService(email.Service)
	r.RegisterReaction(email.Send{Sender: mailer})
}

// RegisterDummy adds the test service, which is not a real one: it stays out of
// /about.json unless DUMMY_SERVICE is true. Tests call it directly.
func RegisterDummy(r *node.Registry) {
	r.RegisterService(dummy.Service)
	r.RegisterTrigger(dummy.Counter{})
	r.RegisterReaction(dummy.Echo{})
}
