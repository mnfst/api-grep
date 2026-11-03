package console

import "net/http"

type Server struct{ gateway Gateway }

func NewServer() *Server { return &Server{gateway: buildGateway()} }

func (s *Server) listKeys(w http.ResponseWriter, r *http.Request) {
	s.gateway.Keys(r.Context(), r.URL.Query().Get("tenant"))
}
