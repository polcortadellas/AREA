package openweather_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/polcortadellas/AREA/server/internal/connectors/openweather"
	"github.com/polcortadellas/AREA/server/internal/node"
)

const key = "secret-api-key"

var start = time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)

// fakeWeather answers every request with status and reply, and records it.
type fakeWeather struct {
	status int
	reply  string
	calls  int
	path   string
	query  url.Values
}

func (f *fakeWeather) transport(t *testing.T) http.RoundTripper {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.calls++
		f.path, f.query = r.URL.Path, r.URL.Query()
		w.WriteHeader(f.status)
		_, _ = io.WriteString(w, f.reply)
	}))
	t.Cleanup(srv.Close)
	target, _ := url.Parse(srv.URL)
	return roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "api.openweathermap.org" {
			t.Errorf("request to %s, want api.openweathermap.org", r.URL.Host)
		}
		r = r.Clone(r.Context())
		r.URL.Scheme, r.URL.Host = target.Scheme, target.Host
		return http.DefaultTransport.RoundTrip(r)
	})
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// clock is moved forward by the tests.
type clock struct{ now time.Time }

func (c *clock) Now() time.Time { return c.now }

func current(temp float64) string {
	return fmt.Sprintf(`{"name": "Barcelona", "dt": %d, "main": {"temp": %v},
		"weather": [{"id": 800, "main": "Clear", "description": "clear sky"}]}`, start.Unix(), temp)
}

func poll(t *testing.T, n node.TriggerNode, config node.Values, cursor string) ([]node.Event, string) {
	t.Helper()
	events, next, err := n.Poll(context.Background(), config, cursor, node.Credentials{})
	if err != nil {
		t.Fatalf("Poll: %v", err)
	}
	return events, next
}

func TestTemperatureAboveFiresOncePerCrossing(t *testing.T) {
	fake := &fakeWeather{status: http.StatusOK}
	c := &clock{now: start}
	n := openweather.TemperatureAbove{Key: key, Transport: fake.transport(t), Now: c.Now}
	config := node.Values{"city": "Barcelona,ES", "threshold": 20.0}

	cursor := ""
	for i, step := range []struct {
		temp  float64
		fires bool
	}{
		{18, false},
		{22, true},
		{23, false},   // still above
		{19.8, false}, // inside the margin, still counts as above
		{19, false},   // back below
		{21, true},
	} {
		fake.reply = current(step.temp)
		events, next := poll(t, n, config, cursor)
		if got := len(events) == 1; got != step.fires || len(events) > 1 {
			t.Fatalf("step %d (%v °C): %d events, want fires=%v", i, step.temp, len(events), step.fires)
		}
		if step.fires {
			out := events[0].Outputs
			if out["city"] != "Barcelona" || out["temperature"] != step.temp || out["condition"] != "clear sky" || out["time"] != "2026-12-18T09:00:00Z" {
				t.Errorf("outputs = %v", out)
			}
		}
		cursor = next
		c.now = c.now.Add(10 * time.Minute)
	}

	if fake.path != "/data/2.5/weather" || fake.query.Get("q") != "Barcelona,ES" ||
		fake.query.Get("units") != "metric" || fake.query.Get("appid") != key {
		t.Errorf("request = %s %v", fake.path, fake.query)
	}
}

func TestTemperatureAboveFiresOnFirstCheckWhenAlreadyAbove(t *testing.T) {
	fake := &fakeWeather{status: http.StatusOK, reply: current(25)}
	c := &clock{now: start}
	n := openweather.TemperatureAbove{Key: key, Transport: fake.transport(t), Now: c.Now}
	config := node.Values{"lat": 41.39, "lon": 2.17, "threshold": 20.0}

	events, cursor := poll(t, n, config, "")
	if len(events) != 1 {
		t.Fatalf("first check: %d events, want 1", len(events))
	}
	if fake.query.Get("lat") != "41.39" || fake.query.Get("lon") != "2.17" || fake.query.Has("q") {
		t.Errorf("query = %v", fake.query)
	}
	c.now = c.now.Add(10 * time.Minute)
	if events, _ := poll(t, n, config, cursor); len(events) != 0 {
		t.Errorf("second check while above: %d events, want 0", len(events))
	}
}

func TestChecksAtMostEveryTenMinutes(t *testing.T) {
	fake := &fakeWeather{status: http.StatusOK, reply: current(10)}
	c := &clock{now: start}
	n := openweather.TemperatureAbove{Key: key, Transport: fake.transport(t), Now: c.Now}
	config := node.Values{"city": "Barcelona", "threshold": 20.0}

	_, cursor := poll(t, n, config, "")
	c.now = c.now.Add(9 * time.Minute)
	if _, next := poll(t, n, config, cursor); next != cursor || fake.calls != 1 {
		t.Errorf("after 9 minutes: %d calls and cursor %q, want 1 call and %q", fake.calls, next, cursor)
	}
	c.now = c.now.Add(time.Minute)
	if poll(t, n, config, cursor); fake.calls != 2 {
		t.Errorf("after 10 minutes: %d calls, want 2", fake.calls)
	}
}

func TestAPIErrors(t *testing.T) {
	config := node.Values{"city": "Nowhere", "threshold": 20.0}
	for _, tc := range []struct {
		status    int
		reply     string
		want      string
		retryable bool
	}{
		{http.StatusUnauthorized, `{"cod": 401, "message": "Invalid API key."}`, "API key was refused", false},
		{http.StatusNotFound, `{"cod": "404", "message": "city not found"}`, "location not found (city not found)", false},
		{http.StatusTooManyRequests, `{"cod": 429, "message": "limit"}`, "429", true},
		{http.StatusBadGateway, `bad gateway`, "502", true},
	} {
		fake := &fakeWeather{status: tc.status, reply: tc.reply}
		n := openweather.TemperatureAbove{Key: key, Transport: fake.transport(t)}
		_, _, err := n.Poll(context.Background(), config, "", node.Credentials{})
		if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Errorf("%d: err = %v, want it to contain %q", tc.status, err, tc.want)
			continue
		}
		if retry, _ := node.Retryable(err); retry != tc.retryable {
			t.Errorf("%d: retryable = %v, want %v", tc.status, retry, tc.retryable)
		}
		if strings.Contains(err.Error(), key) {
			t.Errorf("%d: the error shows the API key: %v", tc.status, err)
		}
	}
}

func TestNetworkErrorHidesTheKey(t *testing.T) {
	failing := roundTripFunc(func(*http.Request) (*http.Response, error) {
		return nil, errors.New("connection reset")
	})
	n := openweather.RainForecast{Key: key, Transport: failing}
	_, _, err := n.Poll(context.Background(), node.Values{"city": "Barcelona", "hours": 6.0}, "", node.Credentials{})
	if err == nil || strings.Contains(err.Error(), key) {
		t.Fatalf("err = %v, want an error without the API key", err)
	}
}

func TestMissingKey(t *testing.T) {
	n := openweather.TemperatureAbove{}
	_, _, err := n.Poll(context.Background(), node.Values{"city": "Barcelona", "threshold": 20.0}, "", node.Credentials{})
	if err == nil || !strings.Contains(err.Error(), "OPENWEATHER_API_KEY") {
		t.Errorf("err = %v, want it to name OPENWEATHER_API_KEY", err)
	}
}

func slot(at time.Time, id int, desc string) string {
	return fmt.Sprintf(`{"dt": %d, "pop": 0.8, "main": {"temp": 12.5},
		"weather": [{"id": %d, "main": "x", "description": "%s"}]}`, at.Unix(), id, desc)
}

func forecast(slots ...string) string {
	return `{"city": {"name": "Barcelona"}, "list": [` + strings.Join(slots, ",") + `]}`
}

func TestRainForecastFiresOncePerSpell(t *testing.T) {
	h := func(n int) time.Time { return start.Add(time.Duration(n) * time.Hour) }
	fake := &fakeWeather{status: http.StatusOK, reply: forecast(
		slot(h(3), 500, "light rain"),
		slot(h(6), 501, "moderate rain"), // same spell
		slot(h(9), 800, "clear sky"),
		slot(h(12), 300, "drizzle"),    // a new spell
		slot(h(15), 600, "snow"),       // not rain
		slot(h(18), 500, "light rain"), // after the window
	)}
	c := &clock{now: start}
	n := openweather.RainForecast{Key: key, Transport: fake.transport(t), Now: c.Now}
	config := node.Values{"city": "Barcelona", "hours": 12.0}

	events, cursor := poll(t, n, config, "")
	if len(events) != 2 || events[0].Outputs["time"] != "2026-12-18T12:00:00Z" || events[1].Outputs["condition"] != "drizzle" {
		t.Fatalf("events = %v, want the spells at 12:00 and 21:00", events)
	}
	out := events[0].Outputs
	if out["city"] != "Barcelona" || out["temperature"] != 12.5 || out["condition"] != "light rain" || out["probability"] != 80.0 {
		t.Errorf("outputs = %v", out)
	}
	if fake.path != "/data/2.5/forecast" {
		t.Errorf("path = %s", fake.path)
	}

	// Same forecast later: nothing new.
	c.now = h(1)
	if events, cursor = poll(t, n, config, cursor); len(events) != 0 {
		t.Fatalf("same forecast: %d events, want 0", len(events))
	}

	// The drizzle goes on into the next step: still the same spell.
	fake.reply = forecast(slot(h(12), 300, "drizzle"), slot(h(15), 500, "light rain"))
	c.now = h(4)
	if events, cursor = poll(t, n, config, cursor); len(events) != 0 {
		t.Fatalf("longer spell: %d events, want 0", len(events))
	}

	// Rain again after a dry step.
	fake.reply = forecast(slot(h(15), 500, "light rain"), slot(h(18), 800, "clear sky"), slot(h(21), 502, "heavy rain"))
	c.now = h(10)
	if events, _ = poll(t, n, config, cursor); len(events) != 1 || events[0].Outputs["condition"] != "heavy rain" {
		t.Fatalf("events = %v, want the heavy rain", events)
	}
}

func TestValidateConfig(t *testing.T) {
	temp, rain := openweather.TemperatureAbove{}, openweather.RainForecast{}
	for _, tc := range []struct {
		node   node.TriggerNode
		config node.Values
		ok     bool
	}{
		{temp, node.Values{"city": "Barcelona,ES", "threshold": 20.0}, true},
		{temp, node.Values{"lat": 41.39, "lon": 2.17, "threshold": -5.0}, true},
		{temp, node.Values{"city": "", "lat": 0.0, "lon": 0.0, "threshold": 0.0}, true},
		{temp, node.Values{"threshold": 20.0}, false},
		{temp, node.Values{"city": "Barcelona", "lat": 41.39, "lon": 2.17, "threshold": 20.0}, false},
		{temp, node.Values{"lat": 41.39, "threshold": 20.0}, false},
		{temp, node.Values{"lat": 91.0, "lon": 2.17, "threshold": 20.0}, false},
		{temp, node.Values{"city": "{{ trigger.city }}", "threshold": 20.0}, false},
		{temp, node.Values{"city": "Barcelona", "threshold": 150.0}, false},
		{rain, node.Values{"city": "Barcelona", "hours": 24.0}, true},
		{rain, node.Values{"city": "Barcelona", "hours": 0.0}, false},
		{rain, node.Values{"city": "Barcelona", "hours": 2.5}, false},
		{rain, node.Values{"city": "Barcelona", "hours": 121.0}, false},
	} {
		err := tc.node.ValidateConfig(tc.config)
		if (err == nil) != tc.ok {
			t.Errorf("%s %v: err = %v, want ok=%v", tc.node.Metadata().ID(), tc.config, err, tc.ok)
		}
		if err != nil && !errors.Is(err, node.ErrInvalidConfig) {
			t.Errorf("%s %v: err = %v, want ErrInvalidConfig", tc.node.Metadata().ID(), tc.config, err)
		}
	}
}
