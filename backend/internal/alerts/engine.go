package alerts

import (
	"fmt"
	"log"
	"sync"
	"tantranms/internal/database"
	"tantranms/internal/models"
)

// Flapping Protection & Recovery Hysteresis State (Feature 17.6.9)
// Require 3 consecutive successful polls before clearing DOWN alert
var (
	pollHysteresisMutex sync.Mutex
	consecutiveUpMap    = make(map[int]int)
	gatewayDownStatus   bool // Tracks if the subnet default gateway / firewall is down
)

// SetGatewayStatus updates the status of the primary subnet gateway
func SetGatewayStatus(alive bool) {
	pollHysteresisMutex.Lock()
	defer pollHysteresisMutex.Unlock()
	gatewayDownStatus = !alive
}

// EvaluateDeviceRules checks device metrics against SLA rules with Enterprise NOC
// Parent-Child Dependency Alarm Suppression (17.1.5) and Flapping Protection (17.6.9)
func EvaluateDeviceRules(d *models.Device, pingAlive bool, latency float64) {
	pollHysteresisMutex.Lock()
	defer pollHysteresisMutex.Unlock()

	isGateway := d.DeviceType == "firewall" || d.DeviceType == "gateway" || d.Hostname == "gw-1"
	if isGateway {
		gatewayDownStatus = !pingAlive
	}

	// 1. Host Status & Flapping Hysteresis Evaluation
	if !pingAlive {
		// Reset consecutive UP count immediately on any failure
		consecutiveUpMap[d.ID] = 0

		// Feature 17.1.5: Parent-Child Dependency Alarm Suppression
		// If an upstream gateway/firewall is DOWN, suppress downstream alarm storm
		if !isGateway && gatewayDownStatus {
			msg := fmt.Sprintf("DEPENDENCY SUPPRESSED: Device %s (%s) is unreachable because upstream Gateway/Firewall is DOWN.", d.Hostname, d.IPAddress)
			log.Printf("[NOC-SUPPRESSED] %s\n", msg)
			// Do not fire critical alert storm for downstream dependencies
			return
		}

		// Fire Root Cause Alert
		msg := fmt.Sprintf("CRITICAL: Device %s (%s) is DOWN! Ping unreachable.", d.Hostname, d.IPAddress)
		log.Println(msg)
		_ = database.InsertAlert(d.ID, "critical", "DeviceDown", msg)
		DispatchWebhookNotification("critical", "DeviceDown", d.Hostname, d.IPAddress, msg)

	} else {
		// Device responded to ping; increment hysteresis counter
		consecutiveUpMap[d.ID]++
		upCount := consecutiveUpMap[d.ID]

		// Require 3 consecutive successful polls before clearing active DOWN alert
		const requiredConsecutivePings = 3
		if upCount >= requiredConsecutivePings {
			_ = database.ClearAlert(d.ID, "DeviceDown")
		} else {
			log.Printf("[NOC-HYSTERESIS] Device %s (%s) UP verification %d/%d; maintaining alarm state to prevent flapping.\n",
				d.Hostname, d.IPAddress, upCount, requiredConsecutivePings)
		}
	}

	// 2. High Latency Rule (> 100ms SLA breach)
	if pingAlive && latency > 100.0 {
		msg := fmt.Sprintf("WARNING: Device %s (%s) high latency detected: %.1f ms", d.Hostname, d.IPAddress, latency)
		log.Println(msg)
		_ = database.InsertAlert(d.ID, "warning", "HighLatency", msg)
		DispatchWebhookNotification("warning", "HighLatency", d.Hostname, d.IPAddress, msg)
	} else if pingAlive && latency <= 100.0 {
		_ = database.ClearAlert(d.ID, "HighLatency")
	}
}

// EvaluateRebootDetection fires a warning alert whenever a device's real OS uptime decreases
// between consecutive SNMP polls (indicating a system reboot or power event).
func EvaluateRebootDetection(d *models.Device, prevUptimeSec int64, newUptimeSec int64) {
	if prevUptimeSec > 300 && newUptimeSec > 0 && newUptimeSec < prevUptimeSec {
		msg := fmt.Sprintf("WARNING: Reboot detected on %s (%s)! Uptime dropped from %ds to %ds.", d.Hostname, d.IPAddress, prevUptimeSec, newUptimeSec)
		log.Println("[NOC-REBOOT]", msg)
		_ = database.InsertAlert(d.ID, "warning", "DeviceRebooted", msg)
		DispatchWebhookNotification("warning", "DeviceRebooted", d.Hostname, d.IPAddress, msg)
	}
}

// EvaluateSSLExpiry fires warning (<=30 days) or critical (<=7 days) alerts based on real TLS cert days remaining.
func EvaluateSSLExpiry(d *models.Device, daysLeft float64) {
	if daysLeft <= 0 {
		return // No TLS certificate detected on port 443
	}
	if daysLeft <= 7 {
		msg := fmt.Sprintf("CRITICAL: SSL/TLS certificate on %s (%s) expires in %.0f day(s)!", d.Hostname, d.IPAddress, daysLeft)
		log.Println("[NOC-SSL]", msg)
		_ = database.InsertAlert(d.ID, "critical", "SSLExpiring", msg)
		DispatchWebhookNotification("critical", "SSLExpiring", d.Hostname, d.IPAddress, msg)
	} else if daysLeft <= 30 {
		msg := fmt.Sprintf("WARNING: SSL/TLS certificate on %s (%s) expires in %.0f day(s).", d.Hostname, d.IPAddress, daysLeft)
		log.Println("[NOC-SSL]", msg)
		_ = database.InsertAlert(d.ID, "warning", "SSLExpiring", msg)
		DispatchWebhookNotification("warning", "SSLExpiring", d.Hostname, d.IPAddress, msg)
	} else {
		_ = database.ClearAlert(d.ID, "SSLExpiring")
	}
}
