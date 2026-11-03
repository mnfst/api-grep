package forecaster

import (
	"net/http"
	"strings"
)

type Query struct {
	Region *string
	Days   *int
	Unit   *string
}

const baseURL = "https://api.example-weather.com"

// Go 1.26: new takes a value as well as a type
func defaults() Query {
	return Query{Region: new("eu-west"), Days: new(3), Unit: new(strings.ToUpper("c"))}
}

func Forecast(body string) (*http.Response, error) {
	q := new(Query)
	*q = defaults()
	return http.Post(baseURL+"/v2/forecasts", "application/json", strings.NewReader(body))
}

func Alerts() (*http.Response, error) {
	return http.Get(*new(baseURL + "/v2/alerts"))
}
