package timer_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/polcortadellas/AREA/server/internal/connectors/timer"
	"github.com/polcortadellas/AREA/server/internal/node"
)

func dailyAt(at, zone string) node.Values {
	return node.Values{"time": at, "timezone": zone}
}

func pollDay(t *testing.T, now string, config node.Values, cursor string) (fired []string, next string) {
	t.Helper()
	clock, err := time.Parse(time.RFC3339, now)
	if err != nil {
		t.Fatal(err)
	}
	events, next, err := timer.EveryDay{Now: func() time.Time { return clock }}.Poll(context.Background(), config, cursor, node.Credentials{})
	if err != nil {
		t.Fatalf("Poll at %s: %v", now, err)
	}
	for _, e := range events {
		at, _ := e.Outputs["fired_at"].(string)
		fired = append(fired, at)
	}
	return fired, next
}

// Each step polls with the cursor the step before stored, as after a restart.
func TestEveryDay(t *testing.T) {
	type step struct{ now, fired string }
	cases := map[string]struct {
		config node.Values
		steps  []step
	}{
		"once per day": {dailyAt("09:00", "UTC"), []step{
			{"2026-12-29T08:55:00Z", ""},
			{"2026-12-29T08:59:59Z", ""},
			{"2026-12-29T09:00:20Z", "2026-12-29T09:00:00Z"},
			{"2026-12-29T09:00:50Z", ""},
			{"2026-12-29T23:59:00Z", ""},
			{"2026-12-30T09:00:00Z", "2026-12-30T09:00:00Z"},
		}},
		"saved after today's time, starts tomorrow": {dailyAt("09:00", "UTC"), []step{
			{"2026-12-29T10:00:00Z", ""},
			{"2026-12-29T10:00:30Z", ""},
			{"2026-12-30T09:00:10Z", "2026-12-30T09:00:00Z"},
		}},
		"missed days start one run": {dailyAt("09:00", "UTC"), []step{
			{"2026-12-29T08:00:00Z", ""},
			{"2027-01-02T08:00:00Z", "2027-01-01T09:00:00Z"},
			{"2027-01-02T08:00:30Z", ""},
			{"2027-01-02T09:00:10Z", "2027-01-02T09:00:00Z"},
		}},
		"the day is the one of the time zone": {dailyAt("00:30", "Asia/Tokyo"), []step{
			{"2026-12-29T15:00:00Z", ""},
			{"2026-12-29T15:30:00Z", "2026-12-29T15:30:00Z"},
			{"2026-12-29T23:00:00Z", ""},
		}},
		"summer time keeps the local time": {dailyAt("09:00", "Europe/Paris"), []step{
			{"2027-03-27T07:00:00Z", ""},
			{"2027-03-27T08:00:00Z", "2027-03-27T08:00:00Z"},
			{"2027-03-28T06:59:00Z", ""},
			{"2027-03-28T07:00:00Z", "2027-03-28T07:00:00Z"},
		}},
		"an hour that happens twice fires once": {dailyAt("02:30", "Europe/Paris"), []step{
			{"2026-10-24T22:00:00Z", ""},
			{"2026-10-25T00:30:00Z", ""},
			{"2026-10-25T01:30:00Z", "2026-10-25T01:30:00Z"},
			{"2026-10-25T02:00:00Z", ""},
			{"2026-10-26T01:30:00Z", "2026-10-26T01:30:00Z"},
		}},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			cursor := ""
			for _, s := range c.steps {
				var fired []string
				fired, cursor = pollDay(t, s.now, c.config, cursor)
				if s.fired == "" && len(fired) != 0 || s.fired != "" && (len(fired) != 1 || fired[0] != s.fired) {
					t.Fatalf("at %s fired %v, want %q", s.now, fired, s.fired)
				}
			}
		})
	}
}

func TestEveryDayValidation(t *testing.T) {
	cases := map[string]struct {
		config node.Values
		valid  bool
	}{
		"utc":               {dailyAt("00:00", "UTC"), true},
		"named zone":        {dailyAt("23:59", "Europe/Madrid"), true},
		"hour 24":           {dailyAt("24:00", "UTC"), false},
		"minute 60":         {dailyAt("09:60", "UTC"), false},
		"one digit":         {dailyAt("9:00", "UTC"), false},
		"seconds":           {dailyAt("09:00:00", "UTC"), false},
		"reference":         {dailyAt("{{ trigger.time }}", "UTC"), false},
		"empty zone":        {dailyAt("09:00", ""), false},
		"zone of the host":  {dailyAt("09:00", "Local"), false},
		"unknown zone":      {dailyAt("09:00", "Europe/Nowhere"), false},
		"path as zone":      {dailyAt("09:00", "../etc/passwd"), false},
		"no zone":           {node.Values{"time": "09:00"}, false},
		"unknown parameter": {node.Values{"time": "09:00", "timezone": "UTC", "minutes": float64(5)}, false},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			err := timer.EveryDay{}.ValidateConfig(c.config)
			if c.valid && err != nil {
				t.Fatalf("ValidateConfig = %v, want nil", err)
			}
			if !c.valid && !errors.Is(err, node.ErrInvalidConfig) {
				t.Fatalf("ValidateConfig = %v, want an ErrInvalidConfig error", err)
			}
		})
	}
	if _, _, err := (timer.EveryDay{}).Poll(context.Background(), dailyAt("09:00", "UTC"), "abc", node.Credentials{}); err == nil {
		t.Error(`Poll accepted the cursor "abc"`)
	}
}
