package timer_test

import (
	"context"
	"errors"
	"strconv"
	"testing"
	"time"

	"github.com/polcortadellas/AREA/server/internal/connectors/timer"
	"github.com/polcortadellas/AREA/server/internal/node"
)

var start = time.Date(2026, 11, 29, 10, 0, 0, 0, time.UTC)

func at(now time.Time) timer.EveryInterval {
	return timer.EveryInterval{Now: func() time.Time { return now }}
}

func every(minutes float64) node.Values {
	return node.Values{"minutes": minutes}
}

func unix(t time.Time) string {
	return strconv.FormatInt(t.Unix(), 10)
}

func poll(t *testing.T, n timer.EveryInterval, config node.Values, cursor string) ([]node.Event, string) {
	t.Helper()
	events, next, err := n.Poll(context.Background(), config, cursor, node.Credentials{})
	if err != nil {
		t.Fatalf("Poll: %v", err)
	}
	return events, next
}

func TestFirstPollOnlyRecordsTheCursor(t *testing.T) {
	events, next := poll(t, at(start), every(5), "")

	if len(events) != 0 {
		t.Fatalf("first poll returned %d events, want 0", len(events))
	}
	if next != unix(start) {
		t.Fatalf("cursor = %q, want %q", next, unix(start))
	}
}

func TestNoEventBeforeTheIntervalHasElapsed(t *testing.T) {
	events, next := poll(t, at(start.Add(4*time.Minute+59*time.Second)), every(5), unix(start))

	if len(events) != 0 {
		t.Fatalf("returned %d events, want 0", len(events))
	}
	if next != unix(start) {
		t.Fatalf("cursor = %q, want it unchanged (%q)", next, unix(start))
	}
}

func TestOneEventOnceTheIntervalHasElapsed(t *testing.T) {
	tick := start.Add(5 * time.Minute)

	events, next := poll(t, at(tick.Add(20*time.Second)), every(5), unix(start))

	if len(events) != 1 {
		t.Fatalf("returned %d events, want 1", len(events))
	}
	if events[0].ID != unix(tick) {
		t.Fatalf("event ID = %q, want %q", events[0].ID, unix(tick))
	}
	if got := events[0].Outputs["fired_at"]; got != "2026-11-29T10:05:00Z" {
		t.Fatalf("fired_at = %v, want 2026-11-29T10:05:00Z", got)
	}
	// The cursor is the tick, not the poll time, so polling late does not shift the schedule.
	if next != unix(tick) {
		t.Fatalf("cursor = %q, want %q", next, unix(tick))
	}
}

func TestPollingTwiceInTheSameIntervalGivesTheSameEventID(t *testing.T) {
	first, _ := poll(t, at(start.Add(5*time.Minute+1*time.Second)), every(5), unix(start))
	second, _ := poll(t, at(start.Add(5*time.Minute+40*time.Second)), every(5), unix(start))

	if len(first) != 1 || len(second) != 1 || first[0].ID != second[0].ID {
		t.Fatalf("events %v and %v, want one event each with the same ID", first, second)
	}
}

func TestMissedIntervalsStartOneRun(t *testing.T) {
	latest := start.Add(15 * time.Minute)

	events, next := poll(t, at(start.Add(17*time.Minute)), every(5), unix(start))

	if len(events) != 1 || events[0].ID != unix(latest) {
		t.Fatalf("events = %v, want one event for the latest tick %q", events, unix(latest))
	}
	if next != unix(latest) {
		t.Fatalf("cursor = %q, want %q", next, unix(latest))
	}
}

func TestPollRejectsAnInvalidCursor(t *testing.T) {
	if _, _, err := at(start).Poll(context.Background(), every(5), "abc", node.Credentials{}); err == nil {
		t.Fatal(`Poll accepted the cursor "abc"`)
	}
}

func TestPollRejectsAnInvalidInterval(t *testing.T) {
	_, _, err := at(start).Poll(context.Background(), every(0), unix(start), node.Credentials{})
	if !errors.Is(err, node.ErrInvalidConfig) {
		t.Fatalf("Poll = %v, want an ErrInvalidConfig error", err)
	}
}

func TestMinutesValidation(t *testing.T) {
	cases := map[string]struct {
		config node.Values
		valid  bool
	}{
		"one minute":        {every(1), true},
		"one week":          {every(7 * 24 * 60), true},
		"zero":              {every(0), false},
		"negative":          {every(-5), false},
		"fraction":          {every(1.5), false},
		"more than a week":  {every(7*24*60 + 1), false},
		"text":              {node.Values{"minutes": "5"}, false},
		"reference":         {node.Values{"minutes": "{{ trigger.count }}"}, false},
		"missing":           {node.Values{}, false},
		"unknown parameter": {node.Values{"minutes": float64(5), "hours": float64(1)}, false},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			err := timer.EveryInterval{}.ValidateConfig(c.config)
			if c.valid && err != nil {
				t.Fatalf("ValidateConfig = %v, want nil", err)
			}
			if !c.valid && !errors.Is(err, node.ErrInvalidConfig) {
				t.Fatalf("ValidateConfig = %v, want an ErrInvalidConfig error", err)
			}
		})
	}
}
