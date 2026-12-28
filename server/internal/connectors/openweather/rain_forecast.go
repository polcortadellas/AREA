package openweather

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// The forecast comes in 3-hour steps for the next 5 days.
const (
	step     = 3 * 60 * 60
	maxHours = 120
)

// RainForecast fires once per spell of rain forecast in the next hours: rainy
// steps that follow one another count as one spell. The cursor keeps the last
// rainy step already announced.
type RainForecast struct {
	node.NoWebhook
	Key       string
	Transport http.RoundTripper
	// Now is used by tests; nil means time.Now.
	Now func() time.Time
}

func (RainForecast) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "rain_forecast",
		Description: "Rain is forecast in the next X hours (checked every 10 minutes).",
	}
}

func (RainForecast) InputSchema() node.Schema {
	return append(node.Schema{
		{Key: "hours", Type: node.TypeNumber, Required: true, Description: fmt.Sprintf("How far ahead to look, a whole number of hours from 1 to %d. The forecast comes in 3-hour steps.", maxHours)},
	}, locationSchema...)
}

func (RainForecast) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "city", Type: node.TypeString, Required: true, Description: "Name of the place, as OpenWeather gives it."},
		{Key: "temperature", Type: node.TypeNumber, Required: true, Description: "Forecast temperature in °C when the rain starts."},
		{Key: "condition", Type: node.TypeString, Required: true, Description: "Forecast weather, e.g. light rain."},
		{Key: "time", Type: node.TypeString, Required: true, Description: "When the rain is expected to start, RFC 3339 (UTC)."},
		{Key: "probability", Type: node.TypeNumber, Required: true, Description: "Chance of rain, from 0 to 100."},
	}
}

func (n RainForecast) ValidateConfig(config node.Values) error {
	if err := n.InputSchema().Validate(config); err != nil {
		return err
	}
	if _, err := hours(config); err != nil {
		return err
	}
	_, err := location(config)
	return err
}

func hours(config node.Values) (time.Duration, error) {
	h, ok := config["hours"].(float64)
	if !ok || h != math.Trunc(h) || h < 1 || h > maxHours {
		return 0, fmt.Errorf("%w: hours must be a whole number from 1 to %d", node.ErrInvalidConfig, maxHours)
	}
	return time.Duration(h) * time.Hour, nil
}

// Weather condition codes 2xx, 3xx and 5xx are thunderstorm, drizzle and rain.
func rainy(w []weather) bool {
	return len(w) > 0 && w[0].ID >= 200 && w[0].ID < 600
}

func (n RainForecast) Poll(ctx context.Context, config node.Values, cursor string, _ node.Credentials) ([]node.Event, string, error) {
	ahead, err := hours(config)
	if err != nil {
		return nil, "", err
	}
	query, err := location(config)
	if err != nil {
		return nil, "", err
	}
	state, checked, err := parseCursor(cursor)
	if err != nil {
		return nil, "", err
	}
	var announced int64
	if state != "" {
		if announced, err = strconv.ParseInt(state, 10, 64); err != nil {
			return nil, "", fmt.Errorf("openweather: invalid cursor %q", cursor)
		}
	}
	now := time.Now()
	if n.Now != nil {
		now = n.Now()
	}
	if now.Sub(checked) < checkEvery {
		return nil, cursor, nil
	}

	var forecast struct {
		City struct {
			Name string `json:"name"`
		} `json:"city"`
		List []struct {
			Dt      int64     `json:"dt"`
			Pop     float64   `json:"pop"`
			Weather []weather `json:"weather"`
			Main    struct {
				Temp float64 `json:"temp"`
			} `json:"main"`
		} `json:"list"`
	}
	if err := get(ctx, n.Transport, n.Key, "/forecast", query, &forecast); err != nil {
		return nil, "", err
	}

	end := now.Add(ahead).Unix()
	var events []node.Event
	for _, s := range forecast.List {
		if s.Dt > end {
			break
		}
		if !rainy(s.Weather) || s.Dt <= announced {
			continue
		}
		if announced == 0 || s.Dt-announced > step {
			events = append(events, node.Event{
				ID: "rain@" + strconv.FormatInt(s.Dt, 10),
				Outputs: node.Values{
					"city":        place(forecast.City.Name, query),
					"temperature": s.Main.Temp,
					"condition":   condition(s.Weather),
					"time":        rfc3339(s.Dt),
					"probability": math.Round(s.Pop * 100),
				},
			})
		}
		announced = s.Dt
	}
	return events, makeCursor(strconv.FormatInt(announced, 10), now), nil
}
