package api

import (
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
	"tantranms/internal/database"

	"github.com/gin-gonic/gin"
)

// CustomAlertRule represents a user-defined per-device or global threshold alert rule.
type CustomAlertRule struct {
	ID        int       `json:"id"`
	Name      string    `json:"name"`
	DeviceID  *int      `json:"device_id"`
	Metric    string    `json:"metric"`    // "cpu", "memory", "disk", "ping", "uptime"
	Operator  string    `json:"operator"`  // ">", ">=", "<", "<="
	Threshold float64   `json:"threshold"`
	Severity  string    `json:"severity"`  // "warning", "critical"
	Enabled   bool      `json:"enabled"`
	CreatedAt time.Time `json:"created_at"`
}

func evalThreshold(val float64, op string, threshold float64) bool {
	switch op {
	case ">":
		return val > threshold
	case ">=":
		return val >= threshold
	case "<":
		return val < threshold
	case "<=":
		return val <= threshold
	default:
		return false
	}
}

// HandleGetAlertRules lists custom alert rules from PostgreSQL.
func HandleGetAlertRules(c *gin.Context) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	rows, err := database.Pool.Query(ctx, `
		SELECT id, name, device_id, metric, operator, threshold, severity, enabled, created_at
		FROM custom_alert_rules ORDER BY id DESC
	`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	rules := make([]CustomAlertRule, 0)
	for rows.Next() {
		var r CustomAlertRule
		if err := rows.Scan(&r.ID, &r.Name, &r.DeviceID, &r.Metric, &r.Operator, &r.Threshold, &r.Severity, &r.Enabled, &r.CreatedAt); err == nil {
			rules = append(rules, r)
		}
	}
	c.JSON(http.StatusOK, gin.H{"rules": rules})
}

// HandleCreateAlertRule creates a new custom threshold alert rule.
func HandleCreateAlertRule(c *gin.Context) {
	var r CustomAlertRule
	if err := c.ShouldBindJSON(&r); err != nil || strings.TrimSpace(r.Name) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "name, metric, operator, and threshold are required"})
		return
	}
	if r.Severity == "" {
		r.Severity = "warning"
	}
	if r.Operator == "" {
		r.Operator = ">"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	err := database.Pool.QueryRow(ctx, `
		INSERT INTO custom_alert_rules (name, device_id, metric, operator, threshold, severity, enabled)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, created_at
	`, r.Name, r.DeviceID, strings.ToLower(r.Metric), r.Operator, r.Threshold, strings.ToLower(r.Severity), r.Enabled).Scan(&r.ID, &r.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"rule": r})
}

// HandleDeleteAlertRule deletes a custom alert rule by ID.
func HandleDeleteAlertRule(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, err := database.Pool.Exec(ctx, `DELETE FROM custom_alert_rules WHERE id = $1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": true, "id": id})
}

// ConfigBackup represents a stored device configuration snapshot.
type ConfigBackup struct {
	ID        int       `json:"id"`
	DeviceID  int       `json:"device_id"`
	Label     string    `json:"label"`
	Content   string    `json:"content,omitempty"`
	SHA256    string    `json:"sha256"`
	CreatedAt time.Time `json:"created_at"`
}

// DiffLine describes a single added/removed/unchanged line between two configs.
type DiffLine struct {
	Type string `json:"type"` // "same", "added", "removed"
	Line string `json:"line"`
}

func computeLineDiff(before, after string) []DiffLine {
	a := strings.Split(strings.ReplaceAll(before, "\r\n", "\n"), "\n")
	b := strings.Split(strings.ReplaceAll(after, "\r\n", "\n"), "\n")

	out := make([]DiffLine, 0, len(a)+len(b))
	i, j := 0, 0
	for i < len(a) && j < len(b) {
		if a[i] == b[j] {
			out = append(out, DiffLine{Type: "same", Line: a[i]})
			i++
			j++
		} else {
			out = append(out, DiffLine{Type: "removed", Line: a[i]})
			out = append(out, DiffLine{Type: "added", Line: b[j]})
			i++
			j++
		}
	}
	for ; i < len(a); i++ {
		out = append(out, DiffLine{Type: "removed", Line: a[i]})
	}
	for ; j < len(b); j++ {
		out = append(out, DiffLine{Type: "added", Line: b[j]})
	}
	return out
}

// HandleGetConfigBackups lists stored configuration snapshots (optionally filtered by ?device_id=).
func HandleGetConfigBackups(c *gin.Context) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	deviceIDStr := c.Query("device_id")

	var query string
	var args []interface{}
	if deviceIDStr != "" {
		id, _ := strconv.Atoi(deviceIDStr)
		query = `SELECT id, device_id, COALESCE(label, ''), sha256, created_at FROM config_backups WHERE device_id = $1 ORDER BY created_at DESC LIMIT 100`
		args = []interface{}{id}
	} else {
		query = `SELECT id, device_id, COALESCE(label, ''), sha256, created_at FROM config_backups ORDER BY created_at DESC LIMIT 100`
	}
	rows, err := database.Pool.Query(ctx, query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	list := make([]ConfigBackup, 0)
	for rows.Next() {
		var cb ConfigBackup
		if err := rows.Scan(&cb.ID, &cb.DeviceID, &cb.Label, &cb.SHA256, &cb.CreatedAt); err == nil {
			list = append(list, cb)
		}
	}
	c.JSON(http.StatusOK, gin.H{"backups": list})
}

// HandleSaveConfigBackup stores a new device configuration backup with SHA-256 checksum.
func HandleSaveConfigBackup(c *gin.Context) {
	var req struct {
		DeviceID int    `json:"device_id"`
		Label    string `json:"label"`
		Content  string `json:"content"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.DeviceID <= 0 || strings.TrimSpace(req.Content) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "device_id and content are required"})
		return
	}
	sum := sha256.Sum256([]byte(req.Content))
	hash := hex.EncodeToString(sum[:])

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var cb ConfigBackup
	err := database.Pool.QueryRow(ctx, `
		INSERT INTO config_backups (device_id, label, content, sha256)
		VALUES ($1, $2, $3, $4)
		RETURNING id, device_id, COALESCE(label, ''), sha256, created_at
	`, req.DeviceID, req.Label, req.Content, hash).Scan(&cb.ID, &cb.DeviceID, &cb.Label, &cb.SHA256, &cb.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"backup": cb})
}

// HandleDiffConfigBackups computes a real line-by-line diff between ?from=<id>&to=<id>.
func HandleDiffConfigBackups(c *gin.Context) {
	fromID, _ := strconv.Atoi(c.Query("from"))
	toID, _ := strconv.Atoi(c.Query("to"))
	if fromID <= 0 || toID <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "from and to backup IDs are required"})
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var fromContent, toContent string
	if err := database.Pool.QueryRow(ctx, `SELECT content FROM config_backups WHERE id = $1`, fromID).Scan(&fromContent); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "from backup not found"})
		return
	}
	if err := database.Pool.QueryRow(ctx, `SELECT content FROM config_backups WHERE id = $1`, toID).Scan(&toContent); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "to backup not found"})
		return
	}
	diff := computeLineDiff(fromContent, toContent)
	added, removed := 0, 0
	for _, d := range diff {
		if d.Type == "added" {
			added++
		} else if d.Type == "removed" {
			removed++
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"from_id": fromID,
		"to_id":   toID,
		"added":   added,
		"removed": removed,
		"diff":    diff,
	})
}

// HandleAgentlessCheck probes SSH (22), WinRM HTTP/HTTPS (5985/5986), and RDP (3389)
// directly without requiring SNMP on the target machine.
func HandleAgentlessCheck(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	devices, err := database.GetAllDevices()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	var devIdx = -1
	for i := range devices {
		if devices[i].ID == id {
			devIdx = i
			break
		}
	}
	if devIdx == -1 {
		c.JSON(http.StatusNotFound, gin.H{"error": "device not found"})
		return
	}
	dev := devices[devIdx]

	probe := func(port int, readBanner bool) gin.H {
		addr := net.JoinHostPort(dev.IPAddress, fmt.Sprintf("%d", port))
		start := time.Now()
		conn, cerr := net.DialTimeout("tcp", addr, 2*time.Second)
		if cerr != nil {
			return gin.H{"port": port, "reachable": false, "latency_ms": 0, "banner": ""}
		}
		defer conn.Close()
		latency := float64(time.Since(start).Microseconds()) / 1000.0
		banner := ""
		if readBanner {
			_ = conn.SetReadDeadline(time.Now().Add(1 * time.Second))
			line, _ := bufio.NewReader(conn).ReadString('\n')
			banner = strings.TrimSpace(line)
		}
		return gin.H{"port": port, "reachable": true, "latency_ms": latency, "banner": banner}
	}

	c.JSON(http.StatusOK, gin.H{
		"device_id": dev.ID,
		"hostname":  dev.Hostname,
		"ip":        dev.IPAddress,
		"ssh":       probe(22, true),
		"winrm_http":  probe(5985, false),
		"winrm_https": probe(5986, false),
		"rdp":       probe(3389, false),
		"checked_at": time.Now().Format(time.RFC3339),
	})
}
