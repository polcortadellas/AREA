package connectors

import (
	"os"

	"github.com/polcortadellas/AREA/server/internal/connectors/discord"
	"github.com/polcortadellas/AREA/server/internal/connectors/dummy"
	"github.com/polcortadellas/AREA/server/internal/connectors/email"
	"github.com/polcortadellas/AREA/server/internal/connectors/github"
	"github.com/polcortadellas/AREA/server/internal/connectors/google"
	"github.com/polcortadellas/AREA/server/internal/connectors/openweather"
	"github.com/polcortadellas/AREA/server/internal/connectors/spotify"
	"github.com/polcortadellas/AREA/server/internal/connectors/timer"
	"github.com/polcortadellas/AREA/server/internal/mail"
	"github.com/polcortadellas/AREA/server/internal/node"
)

// Adding a node only needs its own file and one line here. mailer is used by
// email.send; a nil mailer is fine where reactions are never executed.
// OpenWeather uses the server's API key, read from OPENWEATHER_API_KEY.
func Register(r *node.Registry, mailer mail.Sender) {
	r.RegisterService(dummy.Service)
	r.RegisterTrigger(dummy.Counter{})
	r.RegisterReaction(dummy.Echo{})

	r.RegisterService(discord.Service)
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

	r.RegisterService(google.Service)
	r.RegisterTrigger(google.NewGmail{})
	r.RegisterReaction(google.SendGmail{})
	r.RegisterReaction(google.CreateDriveFile{})

	r.RegisterService(spotify.Service)
	r.RegisterTrigger(spotify.NewSavedTrack{})
	r.RegisterReaction(spotify.AddToPlaylist{})

	weatherKey := os.Getenv("OPENWEATHER_API_KEY")
	r.RegisterService(openweather.Service)
	r.RegisterTrigger(openweather.TemperatureAbove{Key: weatherKey})
	r.RegisterTrigger(openweather.RainForecast{Key: weatherKey})

	r.RegisterService(timer.Service)
	r.RegisterTrigger(timer.EveryInterval{})

	r.RegisterService(email.Service)
	r.RegisterReaction(email.Send{Sender: mailer})
}
