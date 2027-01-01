package poller

import (
	"context"
	"fmt"
	"log"
	"net"
	"strings"
	"time"
	"tantranms/internal/database"
)

// StartSyslogAndTrapListeners starts passive UDP listeners for Syslog (514) and SNMP Traps (162).
// Incoming fault/error packets from known devices are logged as real alerts in PostgreSQL.
func StartSyslogAndTrapListeners() {
	go listenUDP("Syslog", ":514", func(srcIP string, payload string) {
		lower := strings.ToLower(payload)
		if strings.Contains(lower, "error") || strings.Contains(lower, "crit") || strings.Contains(lower, "fail") || strings.Contains(lower, "down") {
			recordPassiveAlert(srcIP, "warning", "Syslog Fault Event", truncateStr(payload, 220))
		}
	})

	go listenUDP("SNMP Trap", ":162", func(srcIP string, payload string) {
		recordPassiveAlert(srcIP, "major", "SNMP Trap Received", fmt.Sprintf("SNMP Trap packet (%d bytes) received from %s", len(payload), srcIP))
	})
}

func listenUDP(label, addr string, onPacket func(srcIP, payload string)) {
	pc, err := net.ListenPacket("udp", addr)
	if err != nil {
		log.Printf("[%s] Listener notice on %s: %v (skipping passive listener)", label, addr, err)
		return
	}
	defer pc.Close()
	log.Printf("[%s] Passive UDP Listener active on %s", label, addr)

	buf := make([]byte, 4096)
	for {
		n, remoteAddr, err := pc.ReadFrom(buf)
		if err != nil {
			continue
		}
		udpAddr, ok := remoteAddr.(*net.UDPAddr)
		if !ok || n == 0 {
			continue
		}
		onPacket(udpAddr.IP.String(), string(buf[:n]))
	}
}

func recordPassiveAlert(srcIP, severity, ruleName, message string) {
	devices, err := database.GetAllDevices()
	if err != nil {
		return
	}
	for _, d := range devices {
		if d.IPAddress == srcIP {
			_ = database.InsertAlert(d.ID, severity, ruleName, message)
			return
		}
	}
}

func truncateStr(s string, maxLen int) string {
	s = strings.TrimSpace(s)
	if len(s) <= maxLen {
		return s
	}
	return s[:maxLen] + "..."
}

// StartRetentionCleaner periodically purges device_metrics older than retentionDays (e.g. 90 days)
// to keep PostgreSQL storage compact and queries fast.
func StartRetentionCleaner(retentionDays int) {
	if retentionDays <= 0 {
		retentionDays = 90
	}
	runCleanup := func() {
		if database.Pool == nil {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		tag, err := database.Pool.Exec(ctx,
			`DELETE FROM device_metrics WHERE recorded_at < NOW() - ($1::int * INTERVAL '1 day')`,
			retentionDays,
		)
		if err == nil && tag.RowsAffected() > 0 {
			log.Printf("[Retention] Purged %d raw metric rows older than %d days", tag.RowsAffected(), retentionDays)
		}
		_, _ = database.Pool.Exec(ctx, `DELETE FROM device_metrics_hourly WHERE bucket_time < NOW() - INTERVAL '365 days'`)
		_, _ = database.Pool.Exec(ctx, `DELETE FROM device_metrics_daily WHERE bucket_time < NOW() - INTERVAL '730 days'`)
	}

	go func() {
		runCleanup()
		ticker := time.NewTicker(24 * time.Hour)
		defer ticker.Stop()
		for range ticker.C {
			runCleanup()
		}
	}()
}

// StartMetricsRollupWorker maintains compact hourly & daily metric rollups so
// Weekly / Monthly / 3M / 6M / Yearly charts load instantaneously with real data.
func StartMetricsRollupWorker() {
	run := func() {
		if err := database.RollupRecentMetrics(); err != nil {
			log.Printf("[Rollup] Notice: %v", err)
		}
	}
	go func() {
		time.Sleep(5 * time.Second)
		run()
		ticker := time.NewTicker(10 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			run()
		}
	}()
}

