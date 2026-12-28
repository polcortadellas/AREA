// Package openweather is the OpenWeather connector. It needs no linked
// account: every call uses the server's API key (OPENWEATHER_API_KEY).
package openweather

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/polcortadellas/AREA/server/internal/node"
)

var Service = node.Service{
	Name:        "openweather",
	Description: "Current weather and forecast from OpenWeather.",
}

const (
	apiURL  = "https://api.openweathermap.org/data/2.5"
	timeout = 10 * time.Second
	// OpenWeather refreshes its data about every 10 minutes and the free plan
	// allows 60 calls a minute, so each workflow calls it at most this often.
	checkEvery = 10 * time.Minute
)

var errNoKey = errors.New("openweather: the server has no OPENWEATHER_API_KEY, see .env.example")

var locationSchema = node.Schema{
	{Key: "city", Type: node.TypeString, Description: "City name, with the country code to avoid mix-ups, e.g. Barcelona,ES. Leave it empty to use lat and lon."},
	{Key: "lat", Type: node.TypeNumber, Description: "Latitude, from -90 to 90. Used with lon instead of city."},
	{Key: "lon", Type: node.TypeNumber, Description: "Longitude, from -180 to 180. Used with lat instead of city."},
}

func present(v any) bool {
	s, isString := v.(string)
	return v != nil && (!isString || strings.TrimSpace(s) != "")
}

// location turns the config into the query OpenWeather expects: q for a city,
// lat and lon for coordinates.
func location(config node.Values) (url.Values, error) {
	city, _ := config["city"].(string)
	city = strings.TrimSpace(city)
	hasLat, hasLon := present(config["lat"]), present(config["lon"])
	switch {
	case city != "" && (hasLat || hasLon):
		return nil, fmt.Errorf("%w: give either city or lat and lon, not both", node.ErrInvalidConfig)
	case city != "":
		if strings.Contains(city, "{{") {
			return nil, fmt.Errorf("%w: city cannot use {{ }} references", node.ErrInvalidConfig)
		}
		return url.Values{"q": {city}}, nil
	case hasLat && hasLon:
		lat, latOK := config["lat"].(float64)
		lon, lonOK := config["lon"].(float64)
		if !latOK || !lonOK || math.Abs(lat) > 90 || math.Abs(lon) > 180 {
			return nil, fmt.Errorf("%w: lat must be from -90 to 90 and lon from -180 to 180", node.ErrInvalidConfig)
		}
		return url.Values{"lat": {formatFloat(lat)}, "lon": {formatFloat(lon)}}, nil
	}
	return nil, fmt.Errorf("%w: give a city, or lat and lon", node.ErrInvalidConfig)
}

func formatFloat(f float64) string {
	return strconv.FormatFloat(f, 'f', -1, 64)
}

// place names the location in outputs when OpenWeather gives no name, e.g. at sea.
func place(name string, query url.Values) string {
	if name != "" {
		return name
	}
	if q := query.Get("q"); q != "" {
		return q
	}
	return query.Get("lat") + "," + query.Get("lon")
}

type weather struct {
	ID          int    `json:"id"`
	Main        string `json:"main"`
	Description string `json:"description"`
}

func condition(w []weather) string {
	if len(w) == 0 {
		return ""
	}
	if w[0].Description != "" {
		return w[0].Description
	}
	return w[0].Main
}

func get(ctx context.Context, transport http.RoundTripper, key, path string, query url.Values, out any) error {
	if key == "" {
		return errNoKey
	}
	q := url.Values{"appid": {key}, "units": {"metric"}}
	for k, v := range query {
		q[k] = v
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, apiURL+path+"?"+q.Encode(), nil)
	if err != nil {
		return fmt.Errorf("openweather: %w", err)
	}
	resp, err := (&http.Client{Transport: transport, Timeout: timeout}).Do(req)
	if err != nil {
		// A *url.Error prints the whole URL, API key included.
		var urlErr *url.Error
		if errors.As(err, &urlErr) {
			err = &url.Error{Op: urlErr.Op, URL: apiURL + path, Err: urlErr.Err}
		}
		return fmt.Errorf("openweather: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	data, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return fmt.Errorf("openweather: reading the response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		var apiErr struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(data, &apiErr)
		msg := apiErr.Message
		if msg == "" {
			msg = http.StatusText(resp.StatusCode)
		}
		switch resp.StatusCode {
		case http.StatusUnauthorized:
			return fmt.Errorf("openweather: the server's API key was refused (%s)", msg)
		case http.StatusNotFound:
			return fmt.Errorf("openweather: location not found (%s)", msg)
		}
		return node.HTTPError(resp, fmt.Errorf("openweather: %d %s", resp.StatusCode, msg))
	}
	if json.Unmarshal(data, out) != nil {
		return errors.New("openweather: unexpected response")
	}
	return nil
}

// Both triggers keep "<state>:<unix time of the last call>" as their cursor.
func parseCursor(cursor string) (state string, checked time.Time, err error) {
	if cursor == "" {
		return "", time.Time{}, nil
	}
	state, sec, ok := strings.Cut(cursor, ":")
	n, convErr := strconv.ParseInt(sec, 10, 64)
	if !ok || convErr != nil {
		return "", time.Time{}, fmt.Errorf("openweather: invalid cursor %q", cursor)
	}
	return state, time.Unix(n, 0), nil
}

func makeCursor(state string, checked time.Time) string {
	return state + ":" + strconv.FormatInt(checked.Unix(), 10)
}

func rfc3339(unix int64) string {
	return time.Unix(unix, 0).UTC().Format(time.RFC3339)
}
