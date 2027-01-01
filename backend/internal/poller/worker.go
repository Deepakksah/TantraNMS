package poller

import (
	"log"
	"time"
	"tantranms/internal/alerts"
	"tantranms/internal/database"
	"tantranms/internal/models"
	"tantranms/internal/ping"
)

// StartBackgroundPoller runs continuous polling routines across all registered devices
func StartBackgroundPoller(interval time.Duration) {
	ticker := time.NewTicker(interval)

	pollAll := func() {
		devices, err := database.GetAllDevices()
		if err != nil {
			log.Println("Background poller failed to query devices:", err)
			return
		}

		for i := range devices {
			dev := devices[i]
			// Concurrent goroutine per device (High concurrency)
			go func(d models.Device) {
				// 1. Fast Ping
				res := ping.FastPing(d.IPAddress, 2*time.Second)

				// 2. Evaluate Alert Rules (Milestone 5)
				alerts.EvaluateDeviceRules(&d, res.Alive, res.LatencyMs)

				// 3. SNMP Poll if alive
				prevUptime := d.UptimeSeconds
				uptime := d.UptimeSeconds
				sysDescr := d.SysDescr
				sysName := d.SysName

				if res.Alive {
					p := NewDevicePoller(&d)
					if err := p.PollCoreInfo(); err == nil {
						uptime = d.UptimeSeconds
						sysDescr = d.SysDescr
						sysName = d.SysName
						alerts.EvaluateRebootDetection(&d, prevUptime, uptime)
					}
					var polledPorts []models.Port
					// Walk IF-MIB Interface Table
					if ports, err := p.PollInterfaces(); err == nil && len(ports) > 0 {
						polledPorts = ports
						_ = database.UpsertPorts(d.ID, ports)
					}
					// Run real HTTP, HTTPS, SSL, DNS, Interface Traffic & Runtime probes
					RunMultiSensorProbes(d, polledPorts)
					// Poll real CPU, Memory, Disk metrics via SNMP
					if cpu, mem, disk, err := p.PollHostMetrics(); err == nil {
						if cpu != nil || mem != nil || disk != nil {
							_ = database.UpdateDeviceTelemetry(d.ID, cpu, mem, disk)
							if cpu != nil {
								_ = database.InsertMetric(d.ID, "cpu", *cpu, 0)
							}
							if mem != nil {
								_ = database.InsertMetric(d.ID, "memory", *mem, 0)
							}
							if disk != nil {
								_ = database.InsertMetric(d.ID, "disk", *disk, 0)
							}
						}
					}
				}

				_ = database.UpdateDeviceStatus(d.ID, res.Alive, res.LatencyMs, uptime, sysDescr, sysName)
				_ = database.InsertMetric(d.ID, "ping", res.LatencyMs, 0)
			}(dev)
		}
	}

	go func() {
		pollAll() // Immediate first poll
		for range ticker.C {
			pollAll()
		}
	}()
	log.Println("Autonomous Background Poller with Alerting started with interval:", interval)
}