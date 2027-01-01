package alerts

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

// WebhookConfig stores Telegram / Discord / Slack / generic webhook notification settings.
type WebhookConfig struct {
	Enabled         bool   `json:"enabled"`
	DiscordURL      string `json:"discord_url"`
	SlackURL        string `json:"slack_url"`
	TelegramToken   string `json:"telegram_bot_token"`
	TelegramChatID  string `json:"telegram_chat_id"`
	GenericWebhook  string `json:"generic_webhook_url"`
}

var (
	webhookFile   = "webhook_config.json"
	webhookLock   sync.RWMutex
	webhookConfig WebhookConfig
)

func init() {
	_ = loadWebhookConfig()
}

func loadWebhookConfig() error {
	data, err := os.ReadFile(webhookFile)
	if err != nil {
		return err
	}
	webhookLock.Lock()
	defer webhookLock.Unlock()
	return json.Unmarshal(data, &webhookConfig)
}

// GetWebhookConfig returns a copy of the active webhook configuration.
func GetWebhookConfig() WebhookConfig {
	webhookLock.RLock()
	defer webhookLock.RUnlock()
	return webhookConfig
}

// SaveWebhookConfig persists webhook settings to webhook_config.json.
func SaveWebhookConfig(cfg WebhookConfig) error {
	webhookLock.Lock()
	webhookConfig = cfg
	webhookLock.Unlock()

	data, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(webhookFile, data, 0600)
}

// SendWebhookMessage sends a formatted notification to Discord, Slack, Telegram, or generic JSON webhook.
func SendWebhookMessage(provider, rawURL, chatID, severity, ruleName, host, ip, message string) error {
	p := strings.ToLower(strings.TrimSpace(provider))
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" && p != "telegram" {
		return fmt.Errorf("empty webhook URL")
	}

	target := rawURL
	var payload map[string]interface{}
	formatted := fmt.Sprintf("[%s] %s — %s (%s)\n%s", strings.ToUpper(severity), ruleName, host, ip, message)

	switch p {
	case "discord":
		payload = map[string]interface{}{"content": formatted}
	case "slack":
		payload = map[string]interface{}{"text": formatted}
	case "telegram":
		token := rawURL
		if !strings.HasPrefix(token, "http") {
			target = fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", token)
		}
		payload = map[string]interface{}{
			"chat_id": chatID,
			"text":    formatted,
		}
	default:
		payload = map[string]interface{}{
			"source":    "TantraNMS",
			"severity":  severity,
			"rule":      ruleName,
			"hostname":  host,
			"ip":        ip,
			"message":   message,
			"timestamp": time.Now().Format(time.RFC3339),
		}
	}

	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	client := &http.Client{Timeout: 8 * time.Second}
	resp, err := client.Post(target, "application/json", bytes.NewReader(body))
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		return fmt.Errorf("webhook returned HTTP %d", resp.StatusCode)
	}
	return nil
}

// DispatchWebhookNotification fans out an alert asynchronously to all configured webhook channels.
func DispatchWebhookNotification(severity, ruleName, host, ip, message string) {
	cfg := GetWebhookConfig()
	if !cfg.Enabled {
		return
	}
	go func() {
		if cfg.DiscordURL != "" {
			if err := SendWebhookMessage("discord", cfg.DiscordURL, "", severity, ruleName, host, ip, message); err != nil {
				log.Printf("[Webhook] Discord error: %v", err)
			}
		}
		if cfg.SlackURL != "" {
			if err := SendWebhookMessage("slack", cfg.SlackURL, "", severity, ruleName, host, ip, message); err != nil {
				log.Printf("[Webhook] Slack error: %v", err)
			}
		}
		if cfg.TelegramToken != "" && cfg.TelegramChatID != "" {
			if err := SendWebhookMessage("telegram", cfg.TelegramToken, cfg.TelegramChatID, severity, ruleName, host, ip, message); err != nil {
				log.Printf("[Webhook] Telegram error: %v", err)
			}
		}
		if cfg.GenericWebhook != "" {
			if err := SendWebhookMessage("generic", cfg.GenericWebhook, "", severity, ruleName, host, ip, message); err != nil {
				log.Printf("[Webhook] Generic webhook error: %v", err)
			}
		}
	}()
}

