package alerts

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSendWebhookMessageProviders(t *testing.T) {
	cases := []struct {
		name     string
		provider string
		chatID   string
		wantKey  string
	}{
		{"discord", "discord", "", "content"},
		{"slack", "slack", "", "text"},
		{"telegram", "telegram", "12345", "chat_id"},
		{"generic", "generic", "", "source"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var received map[string]interface{}
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if err := json.NewDecoder(r.Body).Decode(&received); err != nil {
					t.Errorf("failed decoding webhook body: %v", err)
				}
				w.WriteHeader(http.StatusOK)
			}))
			defer srv.Close()

			err := SendWebhookMessage(tc.provider, srv.URL, tc.chatID, "warning", "DeviceRebooted", "srv-01", "192.0.2.10", "Reboot test")
			if err != nil {
				t.Fatalf("expected nil error, got %v", err)
			}
			if _, ok := received[tc.wantKey]; !ok {
				t.Fatalf("expected payload key %q in %v", tc.wantKey, received)
			}
		})
	}
}

