package api

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGenerateAPIKeyFormat(t *testing.T) {
	plain, prefix, hash, err := generateAPIKey()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(plain) < 40 || plain[:5] != "tnms_" {
		t.Fatalf("invalid key format: %q", plain)
	}
	if len(prefix) == 0 || len(hash) != 64 {
		t.Fatalf("invalid prefix/hash: prefix=%q hashLen=%d", prefix, len(hash))
	}
}

func TestRunHTTPMonitorCheck(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"healthy"}`))
	}))
	defer srv.Close()

	st, code, lat, errMsg := runHTTPMonitorCheck(HTTPMonitor{
		Name: "test-ok", URL: srv.URL, Method: "GET", ExpectedStatus: 200, Keyword: "healthy",
	})
	if st != "up" || code != 200 || lat < 0 || errMsg != "" {
		t.Fatalf("expected up/200, got st=%s code=%d lat=%f err=%s", st, code, lat, errMsg)
	}

	st2, _, _, errMsg2 := runHTTPMonitorCheck(HTTPMonitor{
		Name: "test-miss", URL: srv.URL, Method: "GET", ExpectedStatus: 200, Keyword: "MISSING",
	})
	if st2 != "down" || errMsg2 == "" {
		t.Fatalf("expected down on missing keyword, got st=%s err=%s", st2, errMsg2)
	}
}

