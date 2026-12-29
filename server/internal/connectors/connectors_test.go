package connectors

import (
	"slices"
	"testing"

	"github.com/polcortadellas/AREA/server/internal/node"
)

func TestRegisterBuildsTheCatalogue(t *testing.T) {
	r := node.NewRegistry()
	Register(r, nil)

	for _, id := range []string{"discord.new_message", "github.new_issue", "github.new_pr", "github.issue_assigned", "github.review_requested", "github.pr_merged", "github.ci_failed", "google.new_gmail", "spotify.new_saved_track", "notion.new_page", "openweather.temperature_above", "openweather.rain_forecast", "timer.every_interval", "timer.every_day"} {
		if _, ok := r.Trigger(id); !ok {
			t.Errorf("%s is not registered", id)
		}
	}
	for _, id := range []string{"discord.send_message", "discord.create_forum_thread", "github.create_comment", "github.create_issue", "github.open_issues_summary", "google.send_gmail", "google.create_drive_file", "spotify.add_to_playlist", "notion.create_page", "email.send"} {
		if _, ok := r.Reaction(id); !ok {
			t.Errorf("%s is not registered", id)
		}
	}
}

// The web client offers to link the services that /about.json marks as OAuth2.
func TestOAuthServicesAreMarked(t *testing.T) {
	r := node.NewRegistry()
	Register(r, nil)

	oauth := map[string]bool{}
	for _, s := range r.Services() {
		oauth[s.Name] = s.OAuth2
	}
	if !oauth["github"] || !oauth["google"] || !oauth["spotify"] || !oauth["notion"] {
		t.Error("github, google, spotify and notion must be registered as OAuth2 services")
	}
	if oauth["discord"] || oauth["openweather"] || oauth["timer"] || oauth["email"] {
		t.Error("only services that need a linked account should be marked OAuth2")
	}
}

func TestDummyIsOffUnlessEnabled(t *testing.T) {
	for value, want := range map[string]bool{"": false, "false": false, "true": true} {
		t.Setenv("DUMMY_SERVICE", value)
		r := node.NewRegistry()
		Register(r, nil)

		_, trigger := r.Trigger("dummy.counter")
		_, reaction := r.Reaction("dummy.echo")
		listed := slices.ContainsFunc(r.Services(), func(s node.Service) bool { return s.Name == "dummy" })
		if trigger != want || reaction != want || listed != want {
			t.Errorf("DUMMY_SERVICE=%q: trigger %v, reaction %v, listed %v, want %v", value, trigger, reaction, listed, want)
		}
	}
}

func TestEveryNodeIsDescribed(t *testing.T) {
	t.Setenv("DUMMY_SERVICE", "true")
	r := node.NewRegistry()
	Register(r, nil)

	for _, s := range r.Services() {
		if s.Description == "" {
			t.Errorf("service %s has no description", s.Name)
		}
		var nodes []node.Node
		for _, n := range r.Triggers(s.Name) {
			nodes = append(nodes, n)
		}
		for _, n := range r.Reactions(s.Name) {
			nodes = append(nodes, n)
		}
		for _, n := range nodes {
			if n.Metadata().Description == "" {
				t.Errorf("node %s has no description", n.Metadata().ID())
			}
		}
	}
}
