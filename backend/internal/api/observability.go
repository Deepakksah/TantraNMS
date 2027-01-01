package api

import (
	"fmt"
	"net/http"
	"strings"
	"time"
	"tantranms/internal/alerts"
	"tantranms/internal/database"

	"github.com/gin-gonic/gin"
)

func promEscapeLabel(v string) string {
	v = strings.ReplaceAll(v, `\`, `\\`)
	v = strings.ReplaceAll(v, `"`, `\"`)
	v = strings.ReplaceAll(v, "\n", `\n`)
	return v
}

// HandlePrometheusMetrics exposes real live TantraNMS metrics in Prometheus exposition format.
// Ready to scrape directly from Prometheus / Grafana at GET /metrics.
func HandlePrometheusMetrics(c *gin.Context) {
	devices, err := database.GetAllDevices()
	if err != nil {
		c.String(http.StatusInternalServerError, "# error querying devices: %s\n", err.Error())
		return
	}
	activeAlerts, _ := database.GetActiveAlerts()
	activeAlertCount := len(activeAlerts)

	var b strings.Builder
	b.WriteString("# HELP tantranms_devices_total Total monitored devices.\n")
	b.WriteString("# TYPE tantranms_devices_total gauge\n")
	fmt.Fprintf(&b, "tantranms_devices_total %d\n", len(devices))

	upCount := 0
	for _, d := range devices {
		if d.Status {
			upCount++
		}
	}
	b.WriteString("# HELP tantranms_devices_up Total devices currently reachable.\n")
	b.WriteString("# TYPE tantranms_devices_up gauge\n")
	fmt.Fprintf(&b, "tantranms_devices_up %d\n", upCount)

	b.WriteString("# HELP tantranms_alerts_active Active unresolved alerts.\n")
	b.WriteString("# TYPE tantranms_alerts_active gauge\n")
	fmt.Fprintf(&b, "tantranms_alerts_active %d\n", activeAlertCount)

	b.WriteString("# HELP tantranms_device_up Device reachability (1=up, 0=down).\n")
	b.WriteString("# TYPE tantranms_device_up gauge\n")
	b.WriteString("# HELP tantranms_device_ping_ms Last ICMP ping latency in milliseconds.\n")
	b.WriteString("# TYPE tantranms_device_ping_ms gauge\n")
	b.WriteString("# HELP tantranms_device_cpu_percent Last CPU utilization percentage.\n")
	b.WriteString("# TYPE tantranms_device_cpu_percent gauge\n")
	b.WriteString("# HELP tantranms_device_memory_percent Last memory utilization percentage.\n")
	b.WriteString("# TYPE tantranms_device_memory_percent gauge\n")
	b.WriteString("# HELP tantranms_device_disk_percent Last disk utilization percentage.\n")
	b.WriteString("# TYPE tantranms_device_disk_percent gauge\n")
	b.WriteString("# HELP tantranms_device_uptime_seconds Real OS uptime in seconds.\n")
	b.WriteString("# TYPE tantranms_device_uptime_seconds gauge\n")

	for _, d := range devices {
		labels := fmt.Sprintf(`device="%s",ip="%s",type="%s",vendor="%s"`,
			promEscapeLabel(d.Hostname),
			promEscapeLabel(d.IPAddress),
			promEscapeLabel(d.DeviceType),
			promEscapeLabel(d.Vendor),
		)
		upVal := 0
		if d.Status {
			upVal = 1
		}
		fmt.Fprintf(&b, "tantranms_device_up{%s} %d\n", labels, upVal)
		fmt.Fprintf(&b, "tantranms_device_ping_ms{%s} %.2f\n", labels, d.LastPingMs)
		fmt.Fprintf(&b, "tantranms_device_cpu_percent{%s} %.2f\n", labels, d.CPUPercent)
		fmt.Fprintf(&b, "tantranms_device_memory_percent{%s} %.2f\n", labels, d.MemoryPercent)
		fmt.Fprintf(&b, "tantranms_device_disk_percent{%s} %.2f\n", labels, d.DiskPercent)
		fmt.Fprintf(&b, "tantranms_device_uptime_seconds{%s} %d\n", labels, d.UptimeSeconds)
	}

	c.Data(http.StatusOK, "text/plain; version=0.0.4; charset=utf-8", []byte(b.String()))
}

// HandlePublicStatusPage returns a sanitized, read-only status summary (safe for public /status views).
func HandlePublicStatusPage(c *gin.Context) {
	devices, err := database.GetAllDevices()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to load status"})
		return
	}

	type publicNode struct {
		Name          string  `json:"name"`
		Type          string  `json:"type"`
		Status        string  `json:"status"`
		LatencyMs     float64 `json:"latency_ms"`
		UptimeSeconds int64   `json:"uptime_seconds"`
	}

	nodes := make([]publicNode, 0, len(devices))
	upCount := 0
	for _, d := range devices {
		st := "down"
		if d.Status {
			st = "up"
			upCount++
		}
		nodes = append(nodes, publicNode{
			Name:          d.Hostname,
			Type:          d.DeviceType,
			Status:        st,
			LatencyMs:     d.LastPingMs,
			UptimeSeconds: d.UptimeSeconds,
		})
	}

	overallPct := 100.0
	if len(devices) > 0 {
		overallPct = float64(upCount) * 100.0 / float64(len(devices))
	}
	overallState := "operational"
	if upCount == 0 && len(devices) > 0 {
		overallState = "major_outage"
	} else if upCount < len(devices) {
		overallState = "degraded"
	}

	c.JSON(http.StatusOK, gin.H{
		"system":        "TantraNMS",
		"overall_state": overallState,
		"uptime_pct":    overallPct,
		"total_nodes":   len(devices),
		"online_nodes":  upCount,
		"offline_nodes": len(devices) - upCount,
		"updated_at":    time.Now().Format(time.RFC3339),
		"nodes":         nodes,
	})
}

// HandleTestWebhook dispatches a live test notification to Telegram/Discord/Slack webhook URL.
func HandleTestWebhook(c *gin.Context) {
	var req struct {
		Provider   string `json:"provider"` // "discord", "slack", "telegram", "generic"
		WebhookURL string `json:"webhook_url"`
		ChatID     string `json:"chat_id"`
		Message    string `json:"message"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.WebhookURL) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "webhook_url is required"})
		return
	}
	msg := req.Message
	if msg == "" {
		msg = "TantraNMS test alert — webhook integration is working!"
	}
	if err := alerts.SendWebhookMessage(req.Provider, req.WebhookURL, req.ChatID, "INFO", "WebhookTest", "tantranms-host", "", msg); err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"sent": false, "error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"sent": true, "provider": req.Provider, "message": "Webhook test delivered successfully"})
}

// HandleGetWebhookConfig returns configured webhook channels (with URL/token safely preserved).
func HandleGetWebhookConfig(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"webhook": alerts.GetWebhookConfig()})
}

// HandleSaveWebhookConfig persists Telegram / Discord / Slack webhook settings.
func HandleSaveWebhookConfig(c *gin.Context) {
	var cfg alerts.WebhookConfig
	if err := c.ShouldBindJSON(&cfg); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if err := alerts.SaveWebhookConfig(cfg); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"saved": true, "webhook": cfg})
}
