package database

import (
	"context"
	"fmt"
	"log"
	"math"
	"strings"
	"time"
	"tantranms/internal/models"

	"golang.org/x/crypto/bcrypt"
)

// GetAllDevices loads all devices from PostgreSQL with self-healing migration fallback
func GetAllDevices() ([]models.Device, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	queryWithTelemetry := `
		SELECT id, hostname, ip_address, snmp_version, snmp_community, snmp_port, 
		       COALESCE(os, ''), COALESCE(version, ''), COALESCE(hardware, ''), 
		       COALESCE(sys_name, ''), COALESCE(sys_descr, ''), COALESCE(location, ''), 
		       COALESCE(device_type, 'server'), COALESCE(vendor, 'Generic'), COALESCE(mac_address, ''),
		       status, last_ping_ms, last_polled_at, uptime_seconds,
		       cpu_percent, memory_percent, disk_percent, created_at, updated_at
		FROM devices 
		ORDER BY CASE 
			WHEN ip_address ~ '^([0-9]{1,3}\.){3}[0-9]{1,3}$' 
			THEN string_to_array(ip_address, '.')::int[] 
			ELSE ARRAY[999,999,999,999] 
		END ASC, id ASC
	`
	rows, err := Pool.Query(ctx, queryWithTelemetry)
	if err != nil {
		// Self-healing: if column does not exist, automatically add columns and retry
		if strings.Contains(err.Error(), "does not exist") || strings.Contains(err.Error(), "42703") {
			_, _ = Pool.Exec(ctx, `
				ALTER TABLE devices ADD COLUMN IF NOT EXISTS cpu_percent DOUBLE PRECISION;
				ALTER TABLE devices ADD COLUMN IF NOT EXISTS memory_percent DOUBLE PRECISION;
				ALTER TABLE devices ADD COLUMN IF NOT EXISTS disk_percent DOUBLE PRECISION;
			`)
			rows, err = Pool.Query(ctx, queryWithTelemetry)
		}
		if err != nil {
			// Fallback query without telemetry columns so endpoint NEVER throws 500
			fallbackQuery := `
				SELECT id, hostname, ip_address, snmp_version, snmp_community, snmp_port, 
				       COALESCE(os, ''), COALESCE(version, ''), COALESCE(hardware, ''), 
				       COALESCE(sys_name, ''), COALESCE(sys_descr, ''), COALESCE(location, ''), 
				       COALESCE(device_type, 'server'), COALESCE(vendor, 'Generic'), COALESCE(mac_address, ''),
				       status, last_ping_ms, last_polled_at, uptime_seconds, created_at, updated_at
				FROM devices 
				ORDER BY CASE 
					WHEN ip_address ~ '^([0-9]{1,3}\.){3}[0-9]{1,3}$' 
					THEN string_to_array(ip_address, '.')::int[] 
					ELSE ARRAY[999,999,999,999] 
				END ASC, id ASC
			`
			rowsFallback, errFallback := Pool.Query(ctx, fallbackQuery)
			if errFallback != nil {
				return nil, errFallback
			}
			defer rowsFallback.Close()
			devices := make([]models.Device, 0)
			for rowsFallback.Next() {
				var d models.Device
				if scanErr := rowsFallback.Scan(
					&d.ID, &d.Hostname, &d.IPAddress, &d.SNMPVersion, &d.SNMPCommunity, &d.SNMPPort,
					&d.OS, &d.Version, &d.Hardware,
					&d.SysName, &d.SysDescr, &d.Location,
					&d.DeviceType, &d.Vendor, &d.MACAddress,
					&d.Status, &d.LastPingMs, &d.LastPolledAt, &d.UptimeSeconds, &d.CreatedAt, &d.UpdatedAt,
				); scanErr != nil {
					return nil, scanErr
				}
				devices = append(devices, d)
			}
			return devices, nil
		}
	}
	defer rows.Close()

	devices := make([]models.Device, 0)
	for rows.Next() {
		var d models.Device
		err := rows.Scan(
			&d.ID, &d.Hostname, &d.IPAddress, &d.SNMPVersion, &d.SNMPCommunity, &d.SNMPPort,
			&d.OS, &d.Version, &d.Hardware,
			&d.SysName, &d.SysDescr, &d.Location,
			&d.DeviceType, &d.Vendor, &d.MACAddress,
			&d.Status, &d.LastPingMs, &d.LastPolledAt, &d.UptimeSeconds,
			&d.CPUPercent, &d.MemoryPercent, &d.DiskPercent, &d.CreatedAt, &d.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		devices = append(devices, d)
	}
	return devices, nil
}

// UpsertDiscoveredDevice inserts or updates a discovered device by IP address
func UpsertDiscoveredDevice(d *models.Device) (int, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	var existingID int
	err := Pool.QueryRow(ctx, "SELECT id FROM devices WHERE ip_address = $1 LIMIT 1", d.IPAddress).Scan(&existingID)
	if err == nil && existingID > 0 {
		updateQuery := `
			UPDATE devices 
			SET hostname = $1, os = $2, hardware = $3, location = $4, 
			    device_type = $5, vendor = $6, mac_address = $7, status = $8, 
			    last_ping_ms = $9, last_polled_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
			WHERE id = $10
		`
		_, updateErr := Pool.Exec(ctx, updateQuery, d.Hostname, d.OS, d.Hardware, d.Location, d.DeviceType, d.Vendor, d.MACAddress, d.Status, d.LastPingMs, existingID)
		return existingID, updateErr
	}

	insertQuery := `
		INSERT INTO devices (hostname, ip_address, snmp_version, snmp_community, snmp_port, os, hardware, location, device_type, vendor, mac_address, status, last_ping_ms, last_polled_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, CURRENT_TIMESTAMP)
		RETURNING id
	`
	var newID int
	insertErr := Pool.QueryRow(ctx, insertQuery,
		d.Hostname, d.IPAddress, d.SNMPVersion, d.SNMPCommunity, d.SNMPPort, d.OS, d.Hardware, d.Location, d.DeviceType, d.Vendor, d.MACAddress, d.Status, d.LastPingMs,
	).Scan(&newID)
	return newID, insertErr
}

// InsertDevice inserts a new device into PostgreSQL with all categorization metadata
func InsertDevice(d *models.Device) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	if d.DeviceType == "" {
		d.DeviceType = "server"
	}
	if d.Vendor == "" {
		d.Vendor = "Generic"
	}
	if d.SNMPVersion == "" {
		d.SNMPVersion = "v2c"
	}
	if d.SNMPCommunity == "" {
		d.SNMPCommunity = "public"
	}
	if d.SNMPPort == 0 {
		d.SNMPPort = 161
	}

	query := `
		INSERT INTO devices (
			hostname, ip_address, snmp_version, snmp_community, snmp_port, 
			os, hardware, location, device_type, vendor, mac_address, status, last_ping_ms, last_polled_at
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, CURRENT_TIMESTAMP)
		RETURNING id, created_at, updated_at
	`
	err := Pool.QueryRow(ctx, query,
		d.Hostname, d.IPAddress, d.SNMPVersion, d.SNMPCommunity, d.SNMPPort,
		d.OS, d.Hardware, d.Location, d.DeviceType, d.Vendor, d.MACAddress, d.Status, d.LastPingMs,
	).Scan(&d.ID, &d.CreatedAt, &d.UpdatedAt)
	return err
}

// UpdateDeviceStatus updates ping/uptime and live status, recording genuine outage state transitions
func UpdateDeviceStatus(id int, status bool, latency float64, uptime int64, sysDescr string, sysName string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()

	var oldStatus bool
	var oldUptime int64

	// Read existing status & uptime before updating
	checkQuery := `SELECT status, uptime_seconds FROM devices WHERE id = $1`
	err := Pool.QueryRow(ctx, checkQuery, id).Scan(&oldStatus, &oldUptime)
	if err == nil {
		if oldStatus && !status {
			// UP -> DOWN transition: log start of outage
			_, _ = Pool.Exec(ctx, `
				INSERT INTO device_outages (device_id, outage_start, cause, detection_method, status)
				SELECT $1, CURRENT_TIMESTAMP, 'Host Unreachable (ICMP Ping / SNMP Timeout)', 'ICMP_PING', 'active'
				WHERE NOT EXISTS (
					SELECT 1 FROM device_outages WHERE device_id = $1 AND status = 'active'
				)
			`, id)
		} else if !oldStatus && status {
			// DOWN -> UP transition: resolve active outage and compute duration
			_, _ = Pool.Exec(ctx, `
				UPDATE device_outages 
				SET outage_end = CURRENT_TIMESTAMP, 
				    duration_seconds = GREATEST(1, EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - outage_start))::BIGINT),
				    status = 'resolved'
				WHERE device_id = $1 AND status = 'active'
			`, id)
		}
	}

	query := `
		UPDATE devices 
		SET status = $1, last_ping_ms = $2, uptime_seconds = $3, 
		    sys_descr = CASE WHEN $4 != '' THEN $4 ELSE sys_descr END,
		    sys_name = CASE WHEN $5 != '' THEN $5 ELSE sys_name END,
		    last_polled_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
		WHERE id = $6
	`
	_, err = Pool.Exec(ctx, query, status, latency, uptime, sysDescr, sysName, id)
	return err
}

// UpdateDeviceTelemetry updates live hardware metrics (CPU, Memory, Disk)
func UpdateDeviceTelemetry(id int, cpu *float64, mem *float64, disk *float64) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		UPDATE devices 
		SET cpu_percent = $1, memory_percent = $2, disk_percent = $3, 
		    updated_at = CURRENT_TIMESTAMP
		WHERE id = $4
	`
	_, err := Pool.Exec(ctx, query, cpu, mem, disk, id)
	if err != nil && (strings.Contains(err.Error(), "does not exist") || strings.Contains(err.Error(), "42703")) {
		_, _ = Pool.Exec(ctx, `
			ALTER TABLE devices ADD COLUMN IF NOT EXISTS cpu_percent DOUBLE PRECISION;
			ALTER TABLE devices ADD COLUMN IF NOT EXISTS memory_percent DOUBLE PRECISION;
			ALTER TABLE devices ADD COLUMN IF NOT EXISTS disk_percent DOUBLE PRECISION;
		`)
		_, err = Pool.Exec(ctx, query, cpu, mem, disk, id)
	}
	return err
}

// InsertMetric stores time-series measurement into partitioned device_metrics table
func InsertMetric(deviceID int, metricType string, val1 float64, val2 float64) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		INSERT INTO device_metrics (device_id, metric_type, val_1, val_2, recorded_at)
		VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
	`
	_, err := Pool.Exec(ctx, query, deviceID, metricType, val1, val2)
	return err
}

// GetRecentMetrics fetches recent data points for device charts
func GetRecentMetrics(deviceID int, metricType string, limit int) ([]models.MetricPoint, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT device_id, metric_type, val_1, val_2, recorded_at 
		FROM device_metrics 
		WHERE device_id = $1 AND metric_type = $2 
		ORDER BY recorded_at DESC LIMIT $3
	`
	rows, err := Pool.Query(ctx, query, deviceID, metricType, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var points []models.MetricPoint
	for rows.Next() {
		var p models.MetricPoint
		if err := rows.Scan(&p.DeviceID, &p.MetricType, &p.Val1, &p.Val2, &p.RecordedAt); err != nil {
			return nil, err
		}
		points = append(points, p)
	}
	// reverse to chronological order
	for i, j := 0, len(points)-1; i < j; i, j = i+1, j-1 {
		points[i], points[j] = points[j], points[i]
	}
	return points, nil
}

// RollupRecentMetrics aggregates raw device_metrics into compact hourly & daily rollup tables.
// Runs incrementally (last 48h raw -> hourly, last 35d hourly -> daily) so it stays fast and idempotent.
func RollupRecentMetrics() error {
	if Pool == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	// 1. Raw -> Hourly (last 48 hours)
	hourlySQL := `
		INSERT INTO device_metrics_hourly (device_id, metric_type, bucket_time, val_1, val_2, sample_count)
		SELECT
			device_id,
			metric_type,
			date_trunc('hour', recorded_at) AS bucket_time,
			AVG(val_1) AS val_1,
			AVG(val_2) AS val_2,
			COUNT(*)::int AS sample_count
		FROM device_metrics
		WHERE recorded_at >= NOW() - INTERVAL '48 hours'
		GROUP BY device_id, metric_type, date_trunc('hour', recorded_at)
		ON CONFLICT (device_id, metric_type, bucket_time) DO UPDATE SET
			val_1 = EXCLUDED.val_1,
			val_2 = EXCLUDED.val_2,
			sample_count = EXCLUDED.sample_count
	`
	if _, err := Pool.Exec(ctx, hourlySQL); err != nil {
		return fmt.Errorf("hourly rollup failed: %w", err)
	}

	// 2. Hourly -> Daily (last 35 days)
	dailySQL := `
		INSERT INTO device_metrics_daily (device_id, metric_type, bucket_time, val_1, val_2, sample_count)
		SELECT
			device_id,
			metric_type,
			date_trunc('day', bucket_time) AS bucket_time,
			SUM(val_1 * sample_count) / NULLIF(SUM(sample_count), 0) AS val_1,
			SUM(val_2 * sample_count) / NULLIF(SUM(sample_count), 0) AS val_2,
			SUM(sample_count)::int AS sample_count
		FROM device_metrics_hourly
		WHERE bucket_time >= NOW() - INTERVAL '35 days'
		GROUP BY device_id, metric_type, date_trunc('day', bucket_time)
		ON CONFLICT (device_id, metric_type, bucket_time) DO UPDATE SET
			val_1 = EXCLUDED.val_1,
			val_2 = EXCLUDED.val_2,
			sample_count = EXCLUDED.sample_count
	`
	if _, err := Pool.Exec(ctx, dailySQL); err != nil {
		return fmt.Errorf("daily rollup failed: %w", err)
	}
	return nil
}

// GetMetricsByRange returns genuine time-bucketed PostgreSQL metrics for 1h/6h/24h/7d/1m/3m/6m/1y.
// Returns (chronological points, resolution label, error).
func GetMetricsByRange(deviceID int, metricType string, rangeKey string, fallbackLimit int) ([]models.MetricPoint, string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	key := strings.ToLower(strings.TrimSpace(rangeKey))
	var query string
	var args []interface{}
	var resolution string

	switch key {
	case "1h", "daily_1h":
		resolution = "raw"
		query = `
			SELECT device_id, metric_type, val_1, val_2, recorded_at
			FROM device_metrics
			WHERE device_id = $1 AND metric_type = $2 AND recorded_at >= NOW() - INTERVAL '1 hour'
			ORDER BY recorded_at ASC
			LIMIT 300
		`
		args = []interface{}{deviceID, metricType}
	case "6h":
		resolution = "5m"
		query = `
			SELECT
				$1::int AS device_id,
				$2::text AS metric_type,
				AVG(val_1) AS val_1,
				AVG(val_2) AS val_2,
				to_timestamp(floor(extract(epoch from recorded_at) / 300) * 300) AS recorded_at
			FROM device_metrics
			WHERE device_id = $1 AND metric_type = $2 AND recorded_at >= NOW() - INTERVAL '6 hours'
			GROUP BY 5
			ORDER BY 5 ASC
		`
		args = []interface{}{deviceID, metricType}
	case "24h", "1d", "daily":
		resolution = "15m"
		query = `
			SELECT
				$1::int AS device_id,
				$2::text AS metric_type,
				AVG(val_1) AS val_1,
				AVG(val_2) AS val_2,
				to_timestamp(floor(extract(epoch from recorded_at) / 900) * 900) AS recorded_at
			FROM device_metrics
			WHERE device_id = $1 AND metric_type = $2 AND recorded_at >= NOW() - INTERVAL '24 hours'
			GROUP BY 5
			ORDER BY 5 ASC
		`
		args = []interface{}{deviceID, metricType}
	case "7d", "1w", "weekly":
		resolution = "1h"
		query = `
			SELECT device_id, metric_type, val_1, val_2, bucket_time AS recorded_at
			FROM device_metrics_hourly
			WHERE device_id = $1 AND metric_type = $2 AND bucket_time >= NOW() - INTERVAL '7 days'
			ORDER BY bucket_time ASC
		`
		args = []interface{}{deviceID, metricType}
	case "1m", "30d", "monthly":
		resolution = "1h"
		query = `
			SELECT device_id, metric_type, val_1, val_2, bucket_time AS recorded_at
			FROM device_metrics_hourly
			WHERE device_id = $1 AND metric_type = $2 AND bucket_time >= NOW() - INTERVAL '30 days'
			ORDER BY bucket_time ASC
		`
		args = []interface{}{deviceID, metricType}
	case "3m", "90d":
		resolution = "1d"
		query = `
			SELECT device_id, metric_type, val_1, val_2, bucket_time AS recorded_at
			FROM device_metrics_daily
			WHERE device_id = $1 AND metric_type = $2 AND bucket_time >= NOW() - INTERVAL '90 days'
			ORDER BY bucket_time ASC
		`
		args = []interface{}{deviceID, metricType}
	case "6m", "180d":
		resolution = "1d"
		query = `
			SELECT device_id, metric_type, val_1, val_2, bucket_time AS recorded_at
			FROM device_metrics_daily
			WHERE device_id = $1 AND metric_type = $2 AND bucket_time >= NOW() - INTERVAL '180 days'
			ORDER BY bucket_time ASC
		`
		args = []interface{}{deviceID, metricType}
	case "1y", "365d", "yearly":
		resolution = "1d"
		query = `
			SELECT device_id, metric_type, val_1, val_2, bucket_time AS recorded_at
			FROM device_metrics_daily
			WHERE device_id = $1 AND metric_type = $2 AND bucket_time >= NOW() - INTERVAL '365 days'
			ORDER BY bucket_time ASC
		`
		args = []interface{}{deviceID, metricType}
	default:
		if fallbackLimit <= 0 {
			fallbackLimit = 60
		}
		pts, err := GetRecentMetrics(deviceID, metricType, fallbackLimit)
		return pts, "raw", err
	}

	rows, err := Pool.Query(ctx, query, args...)
	if err != nil {
		return nil, resolution, err
	}
	defer rows.Close()

	points := make([]models.MetricPoint, 0)
	for rows.Next() {
		var p models.MetricPoint
		if err := rows.Scan(&p.DeviceID, &p.MetricType, &p.Val1, &p.Val2, &p.RecordedAt); err != nil {
			return nil, resolution, err
		}
		points = append(points, p)
	}

	// If rollup table has no rows yet for 7d/1m/3m/6m/1y, fall back to live aggregation from raw device_metrics
	if len(points) == 0 && (resolution == "1h" || resolution == "1d") {
		trunc := "hour"
		interval := "7 days"
		switch key {
		case "1m", "30d", "monthly":
			interval = "30 days"
		case "3m", "90d":
			trunc = "day"
			interval = "90 days"
		case "6m", "180d":
			trunc = "day"
			interval = "180 days"
		case "1y", "365d", "yearly":
			trunc = "day"
			interval = "365 days"
		}
		fbQuery := fmt.Sprintf(`
			SELECT
				$1::int AS device_id,
				$2::text AS metric_type,
				AVG(val_1) AS val_1,
				AVG(val_2) AS val_2,
				date_trunc('%s', recorded_at) AS recorded_at
			FROM device_metrics
			WHERE device_id = $1 AND metric_type = $2 AND recorded_at >= NOW() - INTERVAL '%s'
			GROUP BY 5
			ORDER BY 5 ASC
		`, trunc, interval)
		fbRows, fbErr := Pool.Query(ctx, fbQuery, deviceID, metricType)
		if fbErr == nil {
			defer fbRows.Close()
			for fbRows.Next() {
				var p models.MetricPoint
				if err := fbRows.Scan(&p.DeviceID, &p.MetricType, &p.Val1, &p.Val2, &p.RecordedAt); err == nil {
					points = append(points, p)
				}
			}
		}
	}

	return points, resolution, nil
}

// GlobalTrendPoint represents a fleet-wide aggregated historical datapoint for ReportsView.
type GlobalTrendPoint struct {
	Period       string  `json:"period"`
	Timestamp    string  `json:"timestamp"`
	Latency      float64 `json:"latency"`
	BandwidthIn  float64 `json:"bandwidthIn"`
	BandwidthOut float64 `json:"bandwidthOut"`
	Availability float64 `json:"availability"`
	Samples      int     `json:"samples"`
}

// GetGlobalMetricsTrend aggregates genuine fleet latency, traffic, and availability from PostgreSQL.
func GetGlobalMetricsTrend(rangeKey string) ([]GlobalTrendPoint, string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	key := strings.ToLower(strings.TrimSpace(rangeKey))
	var table, timeCol, interval, trunc, labelFmt, resolution string

	switch key {
	case "daily", "24h":
		table = "device_metrics"
		timeCol = "recorded_at"
		interval = "24 hours"
		trunc = "hour"
		labelFmt = "HH24:MI"
		resolution = "1h"
	case "weekly", "7d":
		table = "device_metrics_hourly"
		timeCol = "bucket_time"
		interval = "7 days"
		trunc = "day"
		labelFmt = "Dy DD"
		resolution = "1d"
	case "monthly", "30d", "1m":
		table = "device_metrics_daily"
		timeCol = "bucket_time"
		interval = "30 days"
		trunc = "day"
		labelFmt = "Mon DD"
		resolution = "1d"
	case "yearly", "365d", "1y":
		table = "device_metrics_daily"
		timeCol = "bucket_time"
		interval = "365 days"
		trunc = "month"
		labelFmt = "Mon YYYY"
		resolution = "1mo"
	default:
		table = "device_metrics_hourly"
		timeCol = "bucket_time"
		interval = "7 days"
		trunc = "day"
		labelFmt = "Dy DD"
		resolution = "1d"
	}

	query := fmt.Sprintf(`
		SELECT
			date_trunc('%s', %s) AS bucket,
			to_char(date_trunc('%s', %s), '%s') AS label,
			COALESCE(AVG(val_1) FILTER (WHERE metric_type = 'ping' AND val_1 > 0), 0) AS avg_latency,
			COALESCE(AVG(val_1) FILTER (WHERE metric_type = 'net_traffic'), 0) AS avg_in,
			COALESCE(AVG(val_2) FILTER (WHERE metric_type = 'net_traffic'), 0) AS avg_out,
			COALESCE(
				100.0 * COUNT(*) FILTER (WHERE metric_type = 'ping' AND val_1 > 0)
				/ NULLIF(COUNT(*) FILTER (WHERE metric_type = 'ping'), 0),
				100.0
			) AS availability,
			COUNT(*)::int AS samples
		FROM %s
		WHERE %s >= NOW() - INTERVAL '%s'
		GROUP BY 1, 2
		ORDER BY 1 ASC
	`, trunc, timeCol, trunc, timeCol, labelFmt, table, timeCol, interval)

	rows, err := Pool.Query(ctx, query)
	if err != nil {
		return nil, resolution, err
	}
	defer rows.Close()

	points := make([]GlobalTrendPoint, 0)
	for rows.Next() {
		var ts time.Time
		var pt GlobalTrendPoint
		if err := rows.Scan(&ts, &pt.Period, &pt.Latency, &pt.BandwidthIn, &pt.BandwidthOut, &pt.Availability, &pt.Samples); err != nil {
			return nil, resolution, err
		}
		pt.Timestamp = ts.Format(time.RFC3339)
		points = append(points, pt)
	}
	return points, resolution, nil
}

// InsertAlert creates an active alert record in PostgreSQL
func InsertAlert(deviceID int, severity string, ruleName string, message string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	// Check if active alert already exists to prevent duplicate spam
	var existingID int
	checkQuery := `
		SELECT id FROM alerts 
		WHERE device_id = $1 AND rule_name = $2 AND status = 'active'
		LIMIT 1
	`
	err := Pool.QueryRow(ctx, checkQuery, deviceID, ruleName).Scan(&existingID)
	if err == nil && existingID > 0 {
		return nil // Alert already active
	}

	insertQuery := `
		INSERT INTO alerts (device_id, severity, rule_name, message, status, fired_at)
		VALUES ($1, $2, $3, $4, 'active', CURRENT_TIMESTAMP)
	`
	_, err = Pool.Exec(ctx, insertQuery, deviceID, severity, ruleName, message)
	return err
}

// ClearAlert marks active alerts as cleared
func ClearAlert(deviceID int, ruleName string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		UPDATE alerts 
		SET status = 'cleared', resolved_at = CURRENT_TIMESTAMP 
		WHERE device_id = $1 AND rule_name = $2 AND status = 'active'
	`
	_, err := Pool.Exec(ctx, query, deviceID, ruleName)
	return err
}

// AcknowledgeAlert marks an active alert as acknowledged
func AcknowledgeAlert(id int) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `UPDATE alerts SET status = 'acknowledged' WHERE id = $1`
	_, err := Pool.Exec(ctx, query, id)
	return err
}

// ResolveAlertByID marks an alert as cleared / resolved
func ResolveAlertByID(id int) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `UPDATE alerts SET status = 'cleared', resolved_at = CURRENT_TIMESTAMP WHERE id = $1`
	_, err := Pool.Exec(ctx, query, id)
	return err
}

// GetActiveAlerts fetches all current active alerts
func GetActiveAlerts() ([]models.Alert, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT id, device_id, severity, rule_name, message, status, fired_at, resolved_at 
		FROM alerts 
		ORDER BY id DESC LIMIT 50
	`
	rows, err := Pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var alerts []models.Alert
	for rows.Next() {
		var a models.Alert
		if err := rows.Scan(&a.ID, &a.DeviceID, &a.Severity, &a.RuleName, &a.Message, &a.Status, &a.FiredAt, &a.ResolvedAt); err != nil {
			return nil, err
		}
		alerts = append(alerts, a)
	}
	return alerts, nil
}

// UpsertPorts batch-inserts or updates network ports for a device
func UpsertPorts(deviceID int, ports []models.Port) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	query := `
		INSERT INTO ports (
			device_id, if_index, if_name, if_descr, if_alias, if_type, if_speed, 
			if_oper_status, if_admin_status, if_in_octets, if_out_octets, 
			last_polled_at, updated_at
		) VALUES (
			$1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
		)
		ON CONFLICT (device_id, if_index) DO UPDATE SET
			if_name = EXCLUDED.if_name,
			if_descr = EXCLUDED.if_descr,
			if_speed = EXCLUDED.if_speed,
			if_oper_status = EXCLUDED.if_oper_status,
			if_in_octets = EXCLUDED.if_in_octets,
			if_out_octets = EXCLUDED.if_out_octets,
			last_polled_at = CURRENT_TIMESTAMP,
			updated_at = CURRENT_TIMESTAMP
	`
	for _, p := range ports {
		_, _ = Pool.Exec(ctx, query,
			deviceID, p.IfIndex, p.IfName, p.IfDescr, p.IfAlias, p.IfType, p.IfSpeed,
			p.IfOperStatus, p.IfAdminStatus, p.IfInOctets, p.IfOutOctets,
		)
	}
	return nil
}

// GetDevicePorts retrieves all ports for a specific device
func GetDevicePorts(deviceID int) ([]models.Port, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT id, device_id, if_index, COALESCE(if_name, ''), COALESCE(if_descr, ''), 
		       COALESCE(if_alias, ''), COALESCE(if_type, ''), if_speed, 
		       if_oper_status, if_admin_status, if_in_octets, if_out_octets, 
		       if_in_errors, if_out_errors, if_in_rate_bps, if_out_rate_bps, 
		       last_polled_at, created_at, updated_at
		FROM ports 
		WHERE device_id = $1 
		ORDER BY if_index ASC
	`
	rows, err := Pool.Query(ctx, query, deviceID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var ports []models.Port
	for rows.Next() {
		var p models.Port
		err := rows.Scan(
			&p.ID, &p.DeviceID, &p.IfIndex, &p.IfName, &p.IfDescr,
			&p.IfAlias, &p.IfType, &p.IfSpeed,
			&p.IfOperStatus, &p.IfAdminStatus, &p.IfInOctets, &p.IfOutOctets,
			&p.IfInErrors, &p.IfOutErrors, &p.IfInRateBps, &p.IfOutRateBps,
			&p.LastPolledAt, &p.CreatedAt, &p.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}
		ports = append(ports, p)
	}
	return ports, nil
}

// GetUserByUsernameOrEmail finds a user by username or email
func GetUserByUsernameOrEmail(identifier string) (*models.User, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT id, username, email, password_hash, role, 
		       COALESCE(full_name, ''), COALESCE(phone, ''), COALESCE(department, ''),
		       created_at, updated_at
		FROM users
		WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1)
		LIMIT 1
	`
	var u models.User
	err := Pool.QueryRow(ctx, query, identifier).Scan(
		&u.ID, &u.Username, &u.Email, &u.PasswordHash, &u.Role,
		&u.FullName, &u.Phone, &u.Department,
		&u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

// GetUserByIdentifier finds a user by username, email, or mobile phone
func GetUserByIdentifier(identifier string) (*models.User, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT id, username, email, password_hash, role, 
		       COALESCE(full_name, ''), COALESCE(phone, ''), COALESCE(department, ''),
		       created_at, updated_at
		FROM users
		WHERE LOWER(username) = LOWER($1) 
		   OR LOWER(email) = LOWER($1) 
		   OR phone = $1 
		   OR REPLACE(REPLACE(phone, ' ', ''), '-', '') = REPLACE(REPLACE($1, ' ', ''), '-', '')
		   OR (LENGTH($1) >= 10 AND RIGHT(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '+', ''), 10) = RIGHT(REPLACE(REPLACE(REPLACE($1, ' ', ''), '-', ''), '+', ''), 10))
		LIMIT 1
	`
	var u models.User
	err := Pool.QueryRow(ctx, query, identifier).Scan(
		&u.ID, &u.Username, &u.Email, &u.PasswordHash, &u.Role,
		&u.FullName, &u.Phone, &u.Department,
		&u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

// UpdateUserPassword updates the password hash for a given user ID
func UpdateUserPassword(userID int, newPasswordHash string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`
	_, err := Pool.Exec(ctx, query, newPasswordHash, userID)
	return err
}

// UpdateUserProfile updates user contact and profile information
func UpdateUserProfile(id int, email, phone, fullName, department, role string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		UPDATE users 
		SET email = COALESCE(NULLIF($1, ''), email),
		    phone = COALESCE(NULLIF($2, ''), phone),
		    full_name = COALESCE(NULLIF($3, ''), full_name),
		    department = COALESCE(NULLIF($4, ''), department),
		    role = COALESCE(NULLIF($5, ''), role),
		    updated_at = CURRENT_TIMESTAMP
		WHERE id = $6
	`
	_, err := Pool.Exec(ctx, query, email, phone, fullName, department, role, id)
	return err
}

// CreatePasswordResetOTP stores a 6-digit OTP code in PostgreSQL for mobile and email verification
func CreatePasswordResetOTP(userID int, otpCode string, method string, destination string, duration time.Duration) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	// Invalidate previous active OTPs for this user
	_, _ = Pool.Exec(ctx, "UPDATE password_resets SET used = true WHERE user_id = $1 AND used = false", userID)

	expiresAt := time.Now().Add(duration)
	query := `
		INSERT INTO password_resets (user_id, otp_code, method, destination, expires_at, used, created_at)
		VALUES ($1, $2, $3, $4, $5, false, CURRENT_TIMESTAMP)
	`
	_, err := Pool.Exec(ctx, query, userID, otpCode, method, destination, expiresAt)
	return err
}

// VerifyPasswordResetOTP validates whether the submitted OTP code is valid and unexpired
func VerifyPasswordResetOTP(userID int, otpCode string) (bool, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT id FROM password_resets 
		WHERE user_id = $1 AND otp_code = $2 AND used = false AND expires_at > CURRENT_TIMESTAMP
		ORDER BY id DESC LIMIT 1
	`
	var resetID int
	err := Pool.QueryRow(ctx, query, userID, otpCode).Scan(&resetID)
	if err != nil {
		return false, nil // Invalid or expired
	}

	// Mark used
	_, _ = Pool.Exec(ctx, "UPDATE password_resets SET used = true WHERE id = $1", resetID)
	return true, nil
}

// GetUserByID retrieves a user by their primary key
func GetUserByID(id int) (*models.User, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT id, username, email, password_hash, role, 
		       COALESCE(full_name, ''), COALESCE(phone, ''), COALESCE(department, ''),
		       created_at, updated_at
		FROM users
		WHERE id = $1
		LIMIT 1
	`
	var u models.User
	err := Pool.QueryRow(ctx, query, id).Scan(
		&u.ID, &u.Username, &u.Email, &u.PasswordHash, &u.Role,
		&u.FullName, &u.Phone, &u.Department,
		&u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	return &u, nil
}

// GetAllUsers lists all registered system users
func GetAllUsers() ([]models.User, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT id, username, email, role, 
		       COALESCE(full_name, ''), COALESCE(phone, ''), COALESCE(department, ''),
		       created_at, updated_at
		FROM users
		ORDER BY id ASC
	`
	rows, err := Pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var users []models.User
	for rows.Next() {
		var u models.User
		if err := rows.Scan(
			&u.ID, &u.Username, &u.Email, &u.Role,
			&u.FullName, &u.Phone, &u.Department,
			&u.CreatedAt, &u.UpdatedAt,
		); err != nil {
			return nil, err
		}
		users = append(users, u)
	}
	return users, nil
}

// CreateUser inserts a new user record
func CreateUser(u *models.User) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		INSERT INTO users (username, email, password_hash, role, full_name, phone, department, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		RETURNING id, created_at, updated_at
	`
	return Pool.QueryRow(ctx, query, u.Username, u.Email, u.PasswordHash, u.Role, u.FullName, u.Phone, u.Department).
		Scan(&u.ID, &u.CreatedAt, &u.UpdatedAt)
}

// DeleteUser removes a user by ID
func DeleteUser(id int) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	_, err := Pool.Exec(ctx, "DELETE FROM users WHERE id = $1", id)
	return err
}

// GetAllAlertRecipients retrieves all configured notification recipients with their subscriptions
func GetAllAlertRecipients() ([]models.AlertRecipient, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT id, name, email, phone, COALESCE(department, ''), COALESCE(role, ''), COALESCE(on_call_status, 'active'), created_at
		FROM alert_recipients
		ORDER BY id ASC
	`
	rows, err := Pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var recipients []models.AlertRecipient
	for rows.Next() {
		var r models.AlertRecipient
		if err := rows.Scan(&r.ID, &r.Name, &r.Email, &r.Phone, &r.Department, &r.Role, &r.OnCallStatus, &r.CreatedAt); err != nil {
			return nil, err
		}
		recipients = append(recipients, r)
	}

	// Fetch subscriptions for each recipient
	for i := range recipients {
		subs, err := GetRecipientSubscriptions(recipients[i].ID)
		if err == nil {
			recipients[i].Subscriptions = subs
		}
	}
	return recipients, nil
}

// CreateAlertRecipient inserts a new notification contact
func CreateAlertRecipient(r *models.AlertRecipient) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		INSERT INTO alert_recipients (name, email, phone, department, role, on_call_status, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
		RETURNING id, created_at
	`
	return Pool.QueryRow(ctx, query, r.Name, r.Email, r.Phone, r.Department, r.Role, r.OnCallStatus).
		Scan(&r.ID, &r.CreatedAt)
}

// DeleteAlertRecipient deletes a contact
func DeleteAlertRecipient(id int) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	_, err := Pool.Exec(ctx, "DELETE FROM alert_recipients WHERE id = $1", id)
	return err
}

// GetRecipientSubscriptions retrieves device subscriptions for a contact
func GetRecipientSubscriptions(recipientID int) ([]models.RecipientDeviceRule, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	query := `
		SELECT r.id, r.recipient_id, r.device_id, r.send_email, r.send_sms, r.alert_types, r.created_at,
		       COALESCE(d.hostname, 'Unknown Device'), COALESCE(d.ip_address, ''), COALESCE(d.device_type, 'server')
		FROM recipient_device_rules r
		LEFT JOIN devices d ON r.device_id = d.id
		WHERE r.recipient_id = $1
		ORDER BY r.id ASC
	`
	rows, err := Pool.Query(ctx, query, recipientID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var rules []models.RecipientDeviceRule
	for rows.Next() {
		var rule models.RecipientDeviceRule
		if err := rows.Scan(
			&rule.ID, &rule.RecipientID, &rule.DeviceID, &rule.SendEmail, &rule.SendSMS, &rule.AlertTypes, &rule.CreatedAt,
			&rule.DeviceName, &rule.DeviceIP, &rule.DeviceType,
		); err != nil {
			return nil, err
		}
		rules = append(rules, rule)
	}
	return rules, nil
}

// SaveRecipientSubscriptions saves or replaces device rules for a contact
func SaveRecipientSubscriptions(recipientID int, rules []models.RecipientDeviceRule) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	tx, err := Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// Clear existing rules for this recipient
	if _, err := tx.Exec(ctx, "DELETE FROM recipient_device_rules WHERE recipient_id = $1", recipientID); err != nil {
		return err
	}

	for _, rule := range rules {
		query := `
			INSERT INTO recipient_device_rules (recipient_id, device_id, send_email, send_sms, alert_types, created_at)
			VALUES ($1, $2, $3, $4, $5, CURRENT_TIMESTAMP)
		`
		types := rule.AlertTypes
		if types == "" {
			types = "all"
		}
		if _, err := tx.Exec(ctx, query, recipientID, rule.DeviceID, rule.SendEmail, rule.SendSMS, types); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

// ClearAllDevices truncates all devices, metrics, ports, and sensors for a fresh scan
func ClearAllDevices() error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, err := Pool.Exec(ctx, "TRUNCATE TABLE device_metrics, device_metrics_hourly, device_metrics_daily, ports, sensors, alerts, recipient_device_rules, devices RESTART IDENTITY CASCADE;")
	return err
}

// SeedDefaultUsers seeds default SuperAdmin and Operator accounts
func SeedDefaultUsers() error {
	log.Println("Verifying standard authentication accounts in PostgreSQL...")

	// 1. Standard SuperAdmin: admin / admin123 (and allows 'admin')
	if existingAdmin, _ := GetUserByUsernameOrEmail("admin"); existingAdmin == nil {
		adminPassHash, err := bcrypt.GenerateFromPassword([]byte("admin123"), bcrypt.DefaultCost)
		if err == nil {
			adminAcc := models.User{
				Username:     "admin",
				Email:        "dpkshah99@gmail.com",
				FullName:     "System Administrator",
				Phone:        "+91 9430268457",
				Department:   "NOC Global Administration",
				PasswordHash: string(adminPassHash),
				Role:         "superadmin",
			}
			if err := CreateUser(&adminAcc); err == nil {
				log.Printf("Seeded default SuperAdmin account: %s / admin123", adminAcc.Username)
			}
		}
	} else {
		_ = UpdateUserProfile(existingAdmin.ID, "dpkshah99@gmail.com", "+91 9430268457", "System Administrator", "NOC Global Administration", "superadmin")
	}

	// 2. Named SuperAdmin: deepak.sah / admin123 (configured with user's mobile & email)
	if existingDeepak, _ := GetUserByUsernameOrEmail("deepak.sah"); existingDeepak == nil {
		deepakHash, err := bcrypt.GenerateFromPassword([]byte("admin123"), bcrypt.DefaultCost)
		if err == nil {
			deepakAcc := models.User{
				Username:     "deepak.sah",
				Email:        "dpkshah99@gmail.com",
				FullName:     "Deepak Sah",
				Phone:        "+91 9430268457",
				Department:   "NOC Operations & Architecture",
				PasswordHash: string(deepakHash),
				Role:         "superadmin",
			}
			if err := CreateUser(&deepakAcc); err == nil {
				log.Printf("Seeded SuperAdmin account: %s / admin123", deepakAcc.Username)
			}
		}
	} else {
		_ = UpdateUserProfile(existingDeepak.ID, "dpkshah99@gmail.com", "+91 9430268457", "Deepak Sah", "NOC Operations & Architecture", "superadmin")
	}

	// 3. Ensure Alert Recipient for Deepak Sah exists
	var recipientCount int
	_ = Pool.QueryRow(context.Background(), "SELECT COUNT(*) FROM alert_recipients WHERE email = 'dpkshah99@gmail.com'").Scan(&recipientCount)
	if recipientCount == 0 {
		_, _ = Pool.Exec(context.Background(), `
			INSERT INTO alert_recipients (name, email, phone, department, role, on_call_status, created_at)
			VALUES ('Deepak Sah', 'dpkshah99@gmail.com', '+91 9430268457', 'NOC Operations & Architecture', 'Primary Incident Commander', 'active', CURRENT_TIMESTAMP)
		`)
	}

	// 3. NOC Operator: operator / operator123
	if existingOp, _ := GetUserByUsernameOrEmail("operator"); existingOp == nil {
		opHash, err := bcrypt.GenerateFromPassword([]byte("operator123"), bcrypt.DefaultCost)
		if err == nil {
			opAcc := models.User{
				Username:     "operator",
				Email:        "operator@tantranms.local",
				FullName:     "Enterprise Operator",
				Phone:        "+91 9876543211",
				Department:   "Infrastructure Monitoring",
				PasswordHash: string(opHash),
				Role:         "operator",
			}
			if err := CreateUser(&opAcc); err == nil {
				log.Printf("Seeded Operator account: %s / operator123", opAcc.Username)
			}
		}
	}

	return nil
}

type quarterBounds struct {
	quarter   string
	label     string
	startDate time.Time
	endDate   time.Time
}

func getQuarterBounds(year int) map[string]quarterBounds {
	loc := time.Local
	return map[string]quarterBounds{
		"Q1": {
			quarter:   "Q1",
			label:     fmt.Sprintf("Q1 %d (Jan 1 - Mar 31)", year),
			startDate: time.Date(year, time.January, 1, 0, 0, 0, 0, loc),
			endDate:   time.Date(year, time.March, 31, 23, 59, 59, 999999999, loc),
		},
		"Q2": {
			quarter:   "Q2",
			label:     fmt.Sprintf("Q2 %d (Apr 1 - Jun 30)", year),
			startDate: time.Date(year, time.April, 1, 0, 0, 0, 0, loc),
			endDate:   time.Date(year, time.June, 30, 23, 59, 59, 999999999, loc),
		},
		"Q3": {
			quarter:   "Q3",
			label:     fmt.Sprintf("Q3 %d (Jul 1 - Sep 30)", year),
			startDate: time.Date(year, time.July, 1, 0, 0, 0, 0, loc),
			endDate:   time.Date(year, time.September, 30, 23, 59, 59, 999999999, loc),
		},
		"Q4": {
			quarter:   "Q4",
			label:     fmt.Sprintf("Q4 %d (Oct 1 - Dec 31)", year),
			startDate: time.Date(year, time.October, 1, 0, 0, 0, 0, loc),
			endDate:   time.Date(year, time.December, 31, 23, 59, 59, 999999999, loc),
		},
	}
}

func getCurrentQuarter(t time.Time) string {
	switch t.Month() {
	case time.January, time.February, time.March:
		return "Q1"
	case time.April, time.May, time.June:
		return "Q2"
	case time.July, time.August, time.September:
		return "Q3"
	default:
		return "Q4"
	}
}

func formatDurationSeconds(sec int64) string {
	if sec <= 0 {
		return "0m 0s"
	}
	d := sec / 86400
	sec %= 86400
	h := sec / 3600
	sec %= 3600
	m := sec / 60
	s := sec % 60

	if d > 0 {
		return fmt.Sprintf("%dd %dh %dm", d, h, m)
	}
	if h > 0 {
		return fmt.Sprintf("%dh %dm %ds", h, m, s)
	}
	if m > 0 {
		return fmt.Sprintf("%dm %ds", m, s)
	}
	return fmt.Sprintf("%ds", s)
}

// GetDeviceOutages fetches outages for a specific device or all devices if deviceID == 0
func GetDeviceOutages(deviceID int, limit int) ([]models.DeviceOutage, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if limit <= 0 || limit > 500 {
		limit = 100
	}

	var query string
	var args []interface{}
	if deviceID > 0 {
		query = `
			SELECT id, device_id, outage_start, outage_end, duration_seconds, cause, detection_method, status, created_at
			FROM device_outages
			WHERE device_id = $1
			ORDER BY outage_start DESC
			LIMIT $2
		`
		args = append(args, deviceID, limit)
	} else {
		query = `
			SELECT id, device_id, outage_start, outage_end, duration_seconds, cause, detection_method, status, created_at
			FROM device_outages
			ORDER BY outage_start DESC
			LIMIT $1
		`
		args = append(args, limit)
	}

	rows, err := Pool.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var outages []models.DeviceOutage
	for rows.Next() {
		var o models.DeviceOutage
		if err := rows.Scan(
			&o.ID, &o.DeviceID, &o.OutageStart, &o.OutageEnd,
			&o.DurationSeconds, &o.Cause, &o.DetectionMethod,
			&o.Status, &o.CreatedAt,
		); err != nil {
			return nil, err
		}
		outages = append(outages, o)
	}
	return outages, nil
}

// GetQuarterlySlaReport computes mathematically genuine quarterly uptime SLA for all devices
func GetQuarterlySlaReport(selectedQuarter string, year int) (*models.QuarterlySlaResponse, error) {
	now := time.Now()
	if year <= 0 {
		year = now.Year()
	}

	qBounds := getQuarterBounds(year)
	currQ := getCurrentQuarter(now)

	selectedQuarter = strings.ToUpper(strings.TrimSpace(selectedQuarter))
	if _, ok := qBounds[selectedQuarter]; !ok {
		selectedQuarter = currQ
	}

	// Fetch all registered physical devices and filter strictly to Production Servers
	allDevices, err := GetAllDevices()
	if err != nil {
		return nil, fmt.Errorf("failed to fetch devices for SLA calculation: %w", err)
	}

	var devices []models.Device
	for _, d := range allDevices {
		if strings.EqualFold(d.DeviceType, "server") {
			devices = append(devices, d)
		}
	}

	// Fetch all outages for the full year
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	yearStart := time.Date(year, time.January, 1, 0, 0, 0, 0, time.Local)
	yearEnd := time.Date(year, time.December, 31, 23, 59, 59, 999999999, time.Local)

	outageQuery := `
		SELECT id, device_id, outage_start, outage_end, duration_seconds, cause, detection_method, status, created_at
		FROM device_outages
		WHERE outage_start <= $1 AND (outage_end IS NULL OR outage_end >= $2)
		ORDER BY outage_start DESC
	`
	rows, err := Pool.Query(ctx, outageQuery, yearEnd, yearStart)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch outages: %w", err)
	}
	defer rows.Close()

	// Map outages by device_id
	deviceOutagesMap := make(map[int][]models.DeviceOutage)
	for rows.Next() {
		var o models.DeviceOutage
		if err := rows.Scan(
			&o.ID, &o.DeviceID, &o.OutageStart, &o.OutageEnd,
			&o.DurationSeconds, &o.Cause, &o.DetectionMethod,
			&o.Status, &o.CreatedAt,
		); err == nil {
			deviceOutagesMap[o.DeviceID] = append(deviceOutagesMap[o.DeviceID], o)
		}
	}

	// 1. Compute summary for all 4 quarters (Q1, Q2, Q3, Q4)
	quartersSummary := make(map[string]models.QuarterSlaSummary)
	allQuarterKeys := []string{"Q1", "Q2", "Q3", "Q4"}

	for _, qKey := range allQuarterKeys {
		qb := qBounds[qKey]
		isCur := (year == now.Year() && qKey == currQ)

		if now.Before(qb.startDate) {
			// Future quarter
			quartersSummary[qKey] = models.QuarterSlaSummary{
				Quarter:          qKey,
				Label:            qb.label,
				StartDate:        qb.startDate.Format("2006-01-02"),
				EndDate:          qb.endDate.Format("2006-01-02"),
				UptimePct:        100.0,
				TotalOutages:     0,
				TotalDowntimeSec: 0,
				IsCurrent:        false,
				Status:           "SCHEDULED",
			}
			continue
		}

		effEnd := qb.endDate
		if now.Before(effEnd) {
			effEnd = now
		}
		windowSec := effEnd.Sub(qb.startDate).Seconds()
		if windowSec < 60 {
			windowSec = 60
		}

		var totalDowntimeSec int64
		var totalOutagesCount int
		var sumUptimePct float64

		for _, d := range devices {
			devWindowSec := windowSec
			if d.CreatedAt.After(qb.startDate) && d.CreatedAt.Before(effEnd) {
				devWindowSec = effEnd.Sub(d.CreatedAt).Seconds()
			}
			if devWindowSec < 60 {
				devWindowSec = 60
			}

			var devDownSec int64
			devOutages := deviceOutagesMap[d.ID]
			for _, o := range devOutages {
				oStart := o.OutageStart
				if oStart.Before(qb.startDate) {
					oStart = qb.startDate
				}
				oEnd := now
				if o.OutageEnd != nil {
					oEnd = *o.OutageEnd
				}
				if oEnd.After(effEnd) {
					oEnd = effEnd
				}
				if oEnd.After(oStart) {
					overlapSec := int64(oEnd.Sub(oStart).Seconds())
					devDownSec += overlapSec
					totalOutagesCount++
				}
			}

			totalDowntimeSec += devDownSec
			upSec := devWindowSec - float64(devDownSec)
			if upSec < 0 {
				upSec = 0
			}
			devPct := (upSec / devWindowSec) * 100.0
			if devPct > 100.0 {
				devPct = 100.0
			}
			sumUptimePct += devPct
		}

		avgUptime := 100.0
		if len(devices) > 0 {
			avgUptime = math.Round((sumUptimePct/float64(len(devices)))*100) / 100
		}

		statusLabel := "EXCELLENT"
		if avgUptime < 99.0 {
			statusLabel = "DEGRADED"
		} else if avgUptime < 99.9 {
			statusLabel = "GOOD"
		}

		quartersSummary[qKey] = models.QuarterSlaSummary{
			Quarter:          qKey,
			Label:            qb.label,
			StartDate:        qb.startDate.Format("2006-01-02"),
			EndDate:          qb.endDate.Format("2006-01-02"),
			UptimePct:        avgUptime,
			TotalOutages:     totalOutagesCount,
			TotalDowntimeSec: totalDowntimeSec,
			IsCurrent:        isCur,
			Status:           statusLabel,
		}
	}

	// 2. Compute device-level SLA for the SELECTED quarter
	selBound := qBounds[selectedQuarter]
	selEffEnd := selBound.endDate
	if now.Before(selEffEnd) {
		selEffEnd = now
	}
	selWindowSec := selEffEnd.Sub(selBound.startDate).Seconds()
	if selWindowSec < 60 {
		selWindowSec = 60
	}

	deviceSlaList := make([]models.DeviceQuarterSla, 0, len(devices))
	compliantCount := 0
	breachedCount := 0
	var sumSelectedUptime float64

	for _, d := range devices {
		devWindowSec := selWindowSec
		if d.CreatedAt.After(selBound.startDate) && d.CreatedAt.Before(selEffEnd) {
			devWindowSec = selEffEnd.Sub(d.CreatedAt).Seconds()
		}
		if devWindowSec < 60 {
			devWindowSec = 60
		}

		var devDownSec int64
		var matchedOutages []models.DeviceOutage

		devOutages := deviceOutagesMap[d.ID]
		for _, o := range devOutages {
			oStart := o.OutageStart
			if oStart.Before(selBound.startDate) {
				oStart = selBound.startDate
			}
			oEnd := now
			if o.OutageEnd != nil {
				oEnd = *o.OutageEnd
			}
			if oEnd.After(selEffEnd) {
				oEnd = selEffEnd
			}
			if oEnd.After(oStart) {
				overlapSec := int64(oEnd.Sub(oStart).Seconds())
				devDownSec += overlapSec
				matchedOutages = append(matchedOutages, o)
			}
		}

		upSec := devWindowSec - float64(devDownSec)
		if upSec < 0 {
			upSec = 0
		}
		devPct := (upSec / devWindowSec) * 100.0
		if devPct > 100.0 {
			devPct = 100.0
		}
		devPct = math.Round(devPct*100) / 100

		isCompliant := devPct >= 99.90
		if isCompliant {
			compliantCount++
		} else {
			breachedCount++
		}
		sumSelectedUptime += devPct

		deviceSlaList = append(deviceSlaList, models.DeviceQuarterSla{
			DeviceID:          d.ID,
			Hostname:          d.Hostname,
			IPAddress:         d.IPAddress,
			DeviceType:        d.DeviceType,
			Vendor:            d.Vendor,
			Hardware:          d.Hardware,
			CurrentStatus:     d.Status,
			TotalOutages:      len(matchedOutages),
			DowntimeSeconds:   devDownSec,
			DowntimeFormatted: formatDurationSeconds(devDownSec),
			UptimePercent:     devPct,
			SlaTarget:         99.90,
			IsCompliant:       isCompliant,
			Outages:           matchedOutages,
		})
	}

	overallPct := 100.0
	if len(devices) > 0 {
		overallPct = math.Round((sumSelectedUptime/float64(len(devices)))*100) / 100
	}

	return &models.QuarterlySlaResponse{
		Year:             year,
		SelectedQuarter:  selectedQuarter,
		QuarterLabel:     selBound.label,
		PeriodTotalSec:   int64(selWindowSec),
		OverallUptimePct: overallPct,
		TotalDevices:     len(devices),
		CompliantDevices: compliantCount,
		BreachedDevices:  breachedCount,
		QuartersSummary:  quartersSummary,
		Devices:          deviceSlaList,
	}, nil
}
