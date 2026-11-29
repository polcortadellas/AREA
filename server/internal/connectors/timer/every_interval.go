package timer

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

const maxMinutes = 7 * 24 * 60

// EveryInterval fires once every `minutes`. The cursor is the Unix time of
// the last tick, and the first poll only records it. Ticks are counted from
// that time, so the schedule does not drift with the scheduler's polling.
// Intervals missed while no scheduler was running start a single run.
type EveryInterval struct {
	node.NoWebhook
	// Nil uses time.Now; tests set a fixed clock.
	Now func() time.Time
}

func (EveryInterval) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "every_interval",
		Description: "Fires every X minutes.",
	}
}

func (EveryInterval) InputSchema() node.Schema {
	return node.Schema{
		{Key: "minutes", Type: node.TypeNumber, Required: true, Description: fmt.Sprintf("Minutes between two runs, a whole number from 1 to %d (one week).", maxMinutes)},
	}
}

func (EveryInterval) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "fired_at", Type: node.TypeString, Required: true, Description: "Time of the tick, in RFC 3339 (UTC)."},
	}
}

func (n EveryInterval) ValidateConfig(config node.Values) error {
	if err := n.InputSchema().Validate(config); err != nil {
		return err
	}
	_, err := interval(config)
	return err
}

func interval(config node.Values) (time.Duration, error) {
	m, ok := config["minutes"].(float64)
	if !ok || m != math.Trunc(m) || m < 1 || m > maxMinutes {
		return 0, fmt.Errorf("%w: minutes must be a whole number from 1 to %d", node.ErrInvalidConfig, maxMinutes)
	}
	return time.Duration(m) * time.Minute, nil
}

func (n EveryInterval) Poll(_ context.Context, config node.Values, cursor string, _ node.Credentials) ([]node.Event, string, error) {
	every, err := interval(config)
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

	sec, err := strconv.ParseInt(cursor, 10, 64)
	if err != nil {
		return nil, "", fmt.Errorf("timer.every_interval: invalid cursor %q: %w", cursor, err)
	}
	last := time.Unix(sec, 0)
	elapsed := now.Sub(last)
	if elapsed < every {
		return nil, cursor, nil
	}
	tick := last.Add(elapsed.Truncate(every))
	event := node.Event{
		ID:      strconv.FormatInt(tick.Unix(), 10),
		Outputs: node.Values{"fired_at": tick.UTC().Format(time.RFC3339)},
	}
	return []node.Event{event}, event.ID, nil
}
