package console

import (
	"context"
	"net/http"
	"os"
)

type Key struct{ ID string }

type Gateway interface {
	Keys(ctx context.Context, tenant string) ([]Key, error)
}

// MockGateway serves the console without a running gateway: it sends nothing
type MockGateway struct{ keys []Key }

func (m *MockGateway) Keys(ctx context.Context, tenant string) ([]Key, error) { return m.keys, nil }

type HTTPGateway struct{ hc *http.Client }

func (g *HTTPGateway) Keys(ctx context.Context, tenant string) ([]Key, error) {
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, "https://gw.example-console.com/admin/keys?tenant="+tenant, nil)
	_, err := g.hc.Do(req)
	return nil, err
}

func buildGateway() Gateway {
	if os.Getenv("GATEWAY_MODE") == "mock" {
		return &MockGateway{}
	}
	return &HTTPGateway{hc: http.DefaultClient}
}
