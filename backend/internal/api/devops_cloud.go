package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
	"tantranms/internal/alerts"
	"tantranms/internal/database"

	"github.com/gin-gonic/gin"
)

// HandleLivez is the Kubernetes liveness probe endpoint.
func HandleLivez(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": "alive", "service": "TantraNMS"})
}

// HandleReadyz is the Kubernetes readiness probe endpoint (verifies live PostgreSQL connectivity).
func HandleReadyz(c *gin.Context) {
	if database.Pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "not_ready", "error": "database pool not initialized"})
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := database.Pool.Ping(ctx); err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "not_ready", "error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "ready", "database": "connected"})
}

// HandleOpenAPISpec serves a real OpenAPI 3.0.3 JSON specification for Postman/Swagger/Insomnia/SDKs.
func HandleOpenAPISpec(c *gin.Context) {
	spec := gin.H{
		"openapi": "3.0.3",
		"info": gin.H{
			"title":       "TantraNMS Enterprise NOC API",
			"version":     CurrentVersion,
			"description": "Open-source Network Management, Telemetry, Alerting, and DevOps Observability API.",
			"license":     gin.H{"name": "MIT", "url": "https://opensource.org/licenses/MIT"},
		},
		"servers": []gin.H{{"url": "/"}},
		"paths": gin.H{
			"/livez": gin.H{"get": gin.H{"summary": "Kubernetes liveness probe", "responses": gin.H{"200": gin.H{"description": "Alive"}}}},
			"/readyz": gin.H{"get": gin.H{"summary": "Kubernetes readiness probe (PostgreSQL ping)", "responses": gin.H{"200": gin.H{"description": "Ready"}, "503": gin.H{"description": "Not ready"}}}},
			"/metrics": gin.H{"get": gin.H{"summary": "Prometheus text exposition metrics", "responses": gin.H{"200": gin.H{"description": "Prometheus metrics"}}}},
			"/api/v1/health": gin.H{"get": gin.H{"summary": "Engine health status", "responses": gin.H{"200": gin.H{"description": "OK"}}}},
			"/api/v1/system/version": gin.H{"get": gin.H{"summary": "Check current vs latest GitHub Release version", "responses": gin.H{"200": gin.H{"description": "Version info"}}}},
			"/api/v1/public/status": gin.H{"get": gin.H{"summary": "Public read-only infrastructure status", "responses": gin.H{"200": gin.H{"description": "Status summary"}}}},
			"/api/v1/devices": gin.H{
				"get":  gin.H{"summary": "List all monitored devices", "responses": gin.H{"200": gin.H{"description": "Device inventory"}}},
				"post": gin.H{"summary": "Register a new monitored device", "responses": gin.H{"201": gin.H{"description": "Created"}}},
			},
			"/api/v1/devices/{id}/metrics": gin.H{"get": gin.H{
				"summary": "Get time-bucketed metrics (1h, 6h, 24h, 7d, 1m, 3m, 6m, 1y)",
				"parameters": []gin.H{
					{"name": "id", "in": "path", "required": true, "schema": gin.H{"type": "integer"}},
					{"name": "type", "in": "query", "schema": gin.H{"type": "string", "default": "ping"}},
					{"name": "range", "in": "query", "schema": gin.H{"type": "string", "enum": []string{"1h", "6h", "24h", "7d", "1m", "3m", "6m", "1y"}}},
				},
				"responses": gin.H{"200": gin.H{"description": "Timeseries metrics"}},
			}},
			"/api/v1/devices/{id}/agentless-check": gin.H{"post": gin.H{"summary": "Live TCP probe for SSH (22), WinRM (5985/5986) & RDP (3389)", "responses": gin.H{"200": gin.H{"description": "Probe result"}}}},
			"/api/v1/metrics/trend": gin.H{"get": gin.H{"summary": "Fleet-wide aggregated latency, traffic & availability trend", "responses": gin.H{"200": gin.H{"description": "Trend series"}}}},
			"/api/v1/alerts": gin.H{"get": gin.H{"summary": "List active and historical alerts", "responses": gin.H{"200": gin.H{"description": "Alerts list"}}}},
			"/api/v1/alert-rules": gin.H{
				"get":  gin.H{"summary": "List custom threshold alert rules", "responses": gin.H{"200": gin.H{"description": "Rules list"}}},
				"post": gin.H{"summary": "Create custom threshold alert rule", "responses": gin.H{"201": gin.H{"description": "Rule created"}}},
			},
			"/api/v1/settings/webhooks": gin.H{
				"get":  gin.H{"summary": "Get Telegram/Discord/Slack webhook settings", "responses": gin.H{"200": gin.H{"description": "Webhook config"}}},
				"post": gin.H{"summary": "Save Telegram/Discord/Slack webhook settings", "responses": gin.H{"200": gin.H{"description": "Saved"}}},
			},
			"/api/v1/notifications/webhook/test": gin.H{"post": gin.H{"summary": "Send a live test webhook alert", "responses": gin.H{"200": gin.H{"description": "Sent"}}}},
			"/api/v1/configs/backups": gin.H{
				"get":  gin.H{"summary": "List network device config backups", "responses": gin.H{"200": gin.H{"description": "Backups"}}},
				"post": gin.H{"summary": "Save a new config backup snapshot", "responses": gin.H{"201": gin.H{"description": "Created"}}},
			},
			"/api/v1/configs/diff": gin.H{"get": gin.H{"summary": "Compute line-by-line diff between two config backups", "responses": gin.H{"200": gin.H{"description": "Line diff"}}}},
			"/api/v1/api-keys": gin.H{
				"get":  gin.H{"summary": "List scoped API keys (prefixes only)", "responses": gin.H{"200": gin.H{"description": "API keys"}}},
				"post": gin.H{"summary": "Generate a new scoped API key (shown once)", "responses": gin.H{"201": gin.H{"description": "Key created"}}},
			},
			"/api/v1/http-monitors": gin.H{
				"get":  gin.H{"summary": "List external REST API / HTTP synthetic monitors", "responses": gin.H{"200": gin.H{"description": "Monitors"}}},
				"post": gin.H{"summary": "Create external REST API / HTTP monitor", "responses": gin.H{"201": gin.H{"description": "Monitor created"}}},
			},
			"/api/v1/http-monitors/{id}/check": gin.H{"post": gin.H{"summary": "Execute live HTTP/REST synthetic check", "responses": gin.H{"200": gin.H{"description": "Check result"}}}},
		},
	}
	c.JSON(http.StatusOK, spec)
}

// APIKeyRecord stores only prefix & SHA-256 hash in PostgreSQL (never plaintext).
type APIKeyRecord struct {
	ID         int        `json:"id"`
	Name       string     `json:"name"`
	KeyPrefix  string     `json:"key_prefix"`
	Scopes     string     `json:"scopes"`
	LastUsedAt *time.Time `json:"last_used_at"`
	CreatedAt  time.Time  `json:"created_at"`
}

func generateAPIKey() (plain string, prefix string, hash string, err error) {
	buf := make([]byte, 24)
	if _, err = rand.Read(buf); err != nil {
		return "", "", "", err
	}
	plain = "tnms_" + hex.EncodeToString(buf)
	prefix = plain[:12] + "..."
	sum := sha256.Sum256([]byte(plain))
	hash = hex.EncodeToString(sum[:])
	return plain, prefix, hash, nil
}

// HandleGetAPIKeys lists scoped API key metadata (never exposing secrets).
func HandleGetAPIKeys(c *gin.Context) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	rows, err := database.Pool.Query(ctx, `SELECT id, name, key_prefix, scopes, last_used_at, created_at FROM api_keys ORDER BY id DESC`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	keys := make([]APIKeyRecord, 0)
	for rows.Next() {
		var k APIKeyRecord
		if err := rows.Scan(&k.ID, &k.Name, &k.KeyPrefix, &k.Scopes, &k.LastUsedAt, &k.CreatedAt); err == nil {
			keys = append(keys, k)
		}
	}
	c.JSON(http.StatusOK, gin.H{"api_keys": keys})
}

// HandleCreateAPIKey generates a cryptographically random tnms_ token and returns it once.
func HandleCreateAPIKey(c *gin.Context) {
	var req struct {
		Name   string `json:"name"`
		Scopes string `json:"scopes"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || strings.TrimSpace(req.Name) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "name is required"})
		return
	}
	if strings.TrimSpace(req.Scopes) == "" {
		req.Scopes = "read"
	}
	plain, prefix, hash, err := generateAPIKey()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var rec APIKeyRecord
	err = database.Pool.QueryRow(ctx, `
		INSERT INTO api_keys (name, key_prefix, key_hash, scopes)
		VALUES ($1, $2, $3, $4)
		RETURNING id, name, key_prefix, scopes, last_used_at, created_at
	`, req.Name, prefix, hash, req.Scopes).Scan(&rec.ID, &rec.Name, &rec.KeyPrefix, &rec.Scopes, &rec.LastUsedAt, &rec.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"api_key": rec, "token": plain})
}

// HandleDeleteAPIKey revokes an API key immediately.
func HandleDeleteAPIKey(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, err := database.Pool.Exec(ctx, `DELETE FROM api_keys WHERE id = $1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": true, "id": id})
}

// HTTPMonitor represents an external REST API / SaaS HTTP synthetic check.
type HTTPMonitor struct {
	ID             int        `json:"id"`
	Name           string     `json:"name"`
	URL            string     `json:"url"`
	Method         string     `json:"method"`
	ExpectedStatus int        `json:"expected_status"`
	Keyword        string     `json:"keyword"`
	LastStatus     string     `json:"last_status"`
	LastHTTPCode   int        `json:"last_http_code"`
	LastLatencyMs  float64    `json:"last_latency_ms"`
	LastError      string     `json:"last_error"`
	LastCheckedAt  *time.Time `json:"last_checked_at"`
	CreatedAt      time.Time  `json:"created_at"`
}

func runHTTPMonitorCheck(m HTTPMonitor) (status string, code int, latencyMs float64, errMsg string) {
	method := strings.ToUpper(strings.TrimSpace(m.Method))
	if method == "" {
		method = "GET"
	}
	req, err := http.NewRequest(method, m.URL, nil)
	if err != nil {
		return "down", 0, 0, err.Error()
	}
	req.Header.Set("User-Agent", "TantraNMS-Synthetic/"+CurrentVersion)
	client := &http.Client{Timeout: 8 * time.Second}
	start := time.Now()
	resp, err := client.Do(req)
	latencyMs = float64(time.Since(start).Microseconds()) / 1000.0
	if err != nil {
		return "down", 0, latencyMs, err.Error()
	}
	defer resp.Body.Close()
	code = resp.StatusCode
	expected := m.ExpectedStatus
	if expected <= 0 {
		expected = 200
	}
	if code != expected {
		return "down", code, latencyMs, "unexpected HTTP status"
	}
	if kw := strings.TrimSpace(m.Keyword); kw != "" {
		bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
		if !strings.Contains(string(bodyBytes), kw) {
			return "down", code, latencyMs, "keyword not found in response"
		}
	}
	return "up", code, latencyMs, ""
}

// HandleGetHTTPMonitors lists external REST API synthetic monitors.
func HandleGetHTTPMonitors(c *gin.Context) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	rows, err := database.Pool.Query(ctx, `
		SELECT id, name, url, method, expected_status, COALESCE(keyword,''), last_status,
		       last_http_code, last_latency_ms, COALESCE(last_error,''), last_checked_at, created_at
		FROM http_monitors ORDER BY id DESC
	`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	list := make([]HTTPMonitor, 0)
	for rows.Next() {
		var m HTTPMonitor
		if err := rows.Scan(&m.ID, &m.Name, &m.URL, &m.Method, &m.ExpectedStatus, &m.Keyword,
			&m.LastStatus, &m.LastHTTPCode, &m.LastLatencyMs, &m.LastError, &m.LastCheckedAt, &m.CreatedAt); err == nil {
			list = append(list, m)
		}
	}
	c.JSON(http.StatusOK, gin.H{"monitors": list})
}

// HandleCreateHTTPMonitor adds a new external REST API / HTTP monitor and executes an immediate probe.
func HandleCreateHTTPMonitor(c *gin.Context) {
	var m HTTPMonitor
	if err := c.ShouldBindJSON(&m); err != nil || strings.TrimSpace(m.Name) == "" || strings.TrimSpace(m.URL) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "name and url are required"})
		return
	}
	if !strings.HasPrefix(m.URL, "http://") && !strings.HasPrefix(m.URL, "https://") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "url must start with http:// or https://"})
		return
	}
	if m.Method == "" {
		m.Method = "GET"
	}
	if m.ExpectedStatus <= 0 {
		m.ExpectedStatus = 200
	}

	status, code, latency, errMsg := runHTTPMonitorCheck(m)
	now := time.Now()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	err := database.Pool.QueryRow(ctx, `
		INSERT INTO http_monitors (name, url, method, expected_status, keyword, last_status, last_http_code, last_latency_ms, last_error, last_checked_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		RETURNING id, created_at
	`, m.Name, m.URL, strings.ToUpper(m.Method), m.ExpectedStatus, m.Keyword, status, code, latency, errMsg, now).Scan(&m.ID, &m.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	m.LastStatus = status
	m.LastHTTPCode = code
	m.LastLatencyMs = latency
	m.LastError = errMsg
	m.LastCheckedAt = &now
	c.JSON(http.StatusCreated, gin.H{"monitor": m})
}

// HandleCheckHTTPMonitor executes a live check on an existing REST API monitor.
func HandleCheckHTTPMonitor(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var m HTTPMonitor
	err := database.Pool.QueryRow(ctx, `
		SELECT id, name, url, method, expected_status, COALESCE(keyword,'')
		FROM http_monitors WHERE id = $1
	`, id).Scan(&m.ID, &m.Name, &m.URL, &m.Method, &m.ExpectedStatus, &m.Keyword)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "monitor not found"})
		return
	}
	status, code, latency, errMsg := runHTTPMonitorCheck(m)
	now := time.Now()
	_, _ = database.Pool.Exec(ctx, `
		UPDATE http_monitors SET last_status=$1, last_http_code=$2, last_latency_ms=$3, last_error=$4, last_checked_at=$5 WHERE id=$6
	`, status, code, latency, errMsg, now, id)
	if status == "down" {
		alerts.DispatchWebhookNotification("critical", "APIMonitorDown", m.Name, m.URL, errMsg)
	}
	m.LastStatus = status
	m.LastHTTPCode = code
	m.LastLatencyMs = latency
	m.LastError = errMsg
	m.LastCheckedAt = &now
	c.JSON(http.StatusOK, gin.H{"monitor": m})
}

// HandleDeleteHTTPMonitor removes an HTTP synthetic monitor.
func HandleDeleteHTTPMonitor(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, err := database.Pool.Exec(ctx, `DELETE FROM http_monitors WHERE id = $1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": true, "id": id})
}

