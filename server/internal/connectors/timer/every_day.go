package timer

import (
	"context"
	"fmt"
	"regexp"
	"strconv"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// EveryDay fires once a day at a local time. The cursor is the last tick, so a
// restart does not repeat it, and days missed while no scheduler ran start a single run.
type EveryDay struct {
	node.NoWebhook
	// Nil uses time.Now; tests set a fixed clock.
	Now func() time.Time
}

func (EveryDay) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "every_day",
		Description: "Fires every day at the same time.",
	}
}

func (EveryDay) InputSchema() node.Schema {
	return node.Schema{
		{Key: "time", Type: node.TypeString, Required: true, Description: "Time of day as HH:MM, from 00:00 to 23:59, e.g. 09:00."},
		{Key: "timezone", Type: node.TypeString, Required: true, Description: "Time zone of that time, e.g. Europe/Paris or UTC. It follows summer time."},
	}
}

func (EveryDay) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "fired_at", Type: node.TypeString, Required: true, Description: "Time of the tick, in RFC 3339 (UTC)."},
	}
}

func (n EveryDay) ValidateConfig(config node.Values) error {
	if err := n.InputSchema().Validate(config); err != nil {
		return err
	}
	_, _, _, err := daily(config)
	return err
}

var timeRe = regexp.MustCompile(`^([01]\d|2[0-3]):([0-5]\d)$`)

func daily(config node.Values) (hour, minute int, loc *time.Location, err error) {
	at, _ := config["time"].(string)
	m := timeRe.FindStringSubmatch(at)
	if m == nil {
		return 0, 0, nil, fmt.Errorf("%w: time must look like HH:MM, from 00:00 to 23:59", node.ErrInvalidConfig)
	}
	hour, _ = strconv.Atoi(m[1])
	minute, _ = strconv.Atoi(m[2])

	// Go reads "" as UTC and "Local" as the zone of the server: neither says which zone it is.
	zone, _ := config["timezone"].(string)
	loc, err = time.LoadLocation(zone)
	if err != nil || zone == "" || zone == "Local" {
		return 0, 0, nil, fmt.Errorf("%w: timezone must be a time zone name, like Europe/Paris or UTC", node.ErrInvalidConfig)
	}
	return hour, minute, loc, nil
}

func (n EveryDay) Poll(_ context.Context, config node.Values, cursor string, _ node.Credentials) ([]node.Event, string, error) {
	hour, minute, loc, err := daily(config)
	if err != nil {
		return nil, "", err
	}
	now := time.Now()
	if n.Now != nil {
		now = n.Now()
	}
	if cursor == "" {
		return nil, strconv.FormatInt(now.Unix(), 10), nil
	}
	last, err := strconv.ParseInt(cursor, 10, 64)
	if err != nil {
		return nil, "", fmt.Errorf("timer.every_day: invalid cursor %q: %w", cursor, err)
	}

	// time.Date also handles the days of 23 and 25 hours, adding 24 hours would not.
	y, m, d := now.In(loc).Date()
	tick := time.Date(y, m, d, hour, minute, 0, 0, loc)
	if tick.After(now) {
		tick = time.Date(y, m, d-1, hour, minute, 0, 0, loc)
	}
	if tick.Unix() <= last {
		return nil, cursor, nil
	}
	event := node.Event{
		ID:      strconv.FormatInt(tick.Unix(), 10),
		Outputs: node.Values{"fired_at": tick.UTC().Format(time.RFC3339)},
	}
	return []node.Event{event}, event.ID, nil
}
