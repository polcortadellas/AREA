package openweather

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

// The temperature must fall this far below the threshold before a new
// crossing can fire, so small changes around the threshold fire only once.
const margin = 0.5

// TemperatureAbove fires when the temperature goes above the threshold, and
// not again while it stays above. The first check counts as a crossing when
// it is already above.
type TemperatureAbove struct {
	node.NoWebhook
	Key       string
	Transport http.RoundTripper
	// Now is used by tests; nil means time.Now.
	Now func() time.Time
}

func (TemperatureAbove) Metadata() node.Metadata {
	return node.Metadata{
		Service:     Service.Name,
		Name:        "temperature_above",
		Description: "The temperature goes above a threshold (checked every 10 minutes).",
	}
}

func (TemperatureAbove) InputSchema() node.Schema {
	return append(node.Schema{
		{Key: "threshold", Type: node.TypeNumber, Required: true, Description: "Temperature in °C, from -100 to 100."},
	}, locationSchema...)
}

func (TemperatureAbove) OutputSchema() node.Schema {
	return node.Schema{
		{Key: "city", Type: node.TypeString, Required: true, Description: "Name of the place, as OpenWeather gives it."},
		{Key: "temperature", Type: node.TypeNumber, Required: true, Description: "Temperature in °C."},
		{Key: "condition", Type: node.TypeString, Required: true, Description: "Weather, e.g. clear sky."},
		{Key: "time", Type: node.TypeString, Required: true, Description: "Time of the measure, RFC 3339 (UTC)."},
	}
}

func (n TemperatureAbove) ValidateConfig(config node.Values) error {
	if err := n.InputSchema().Validate(config); err != nil {
		return err
	}
	if _, err := threshold(config); err != nil {
		return err
	}
	_, err := location(config)
	return err
}

func threshold(config node.Values) (float64, error) {
	t, ok := config["threshold"].(float64)
	if !ok || t < -100 || t > 100 {
		return 0, fmt.Errorf("%w: threshold must be a number of °C from -100 to 100", node.ErrInvalidConfig)
	}
	return t, nil
}

func (n TemperatureAbove) Poll(ctx context.Context, config node.Values, cursor string, _ node.Credentials) ([]node.Event, string, error) {
	limit, err := threshold(config)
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
	now := time.Now()
	if n.Now != nil {
		now = n.Now()
	}
	if now.Sub(checked) < checkEvery {
		return nil, cursor, nil
	}

	var current struct {
		Name    string    `json:"name"`
		Dt      int64     `json:"dt"`
		Weather []weather `json:"weather"`
		Main    struct {
			Temp float64 `json:"temp"`
		} `json:"main"`
	}
	if err := get(ctx, n.Transport, n.Key, "/weather", query, &current); err != nil {
		return nil, "", err
	}

	temp := current.Main.Temp
	switch {
	case state != "above" && temp > limit:
		event := node.Event{
			ID: "above@" + strconv.FormatInt(current.Dt, 10),
			Outputs: node.Values{
				"city":        place(current.Name, query),
				"temperature": temp,
				"condition":   condition(current.Weather),
				"time":        rfc3339(current.Dt),
			},
		}
		return []node.Event{event}, makeCursor("above", now), nil
	case state == "above" && temp >= limit-margin:
		return nil, makeCursor("above", now), nil
	}
	return nil, makeCursor("below", now), nil
}
