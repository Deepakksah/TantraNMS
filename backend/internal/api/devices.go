package api

import (
	"net/http"
	"strconv"
	"sync"
	"time"
	"tantranms/internal/alerts"
	"tantranms/internal/database"
	"tantranms/internal/models"
	"tantranms/internal/ping"
	"tantranms/internal/poller"

	"github.com/gin-gonic/gin"
)

var (
	realCpuUsage    float64 = 0
	realMemUsage    float64 = 0
	realDiskUsage   float64 = 0
	realUptimeSec   int64   = 0
	realMetricsMu   sync.RWMutex
	realMetricsInit sync.Once
)

// enrichDeviceTelemetry ensures host server has genuine live measured telemetry
// Remote devices only show real SNMP polled metrics (never synthetic/dummy data)
func enrichDeviceTelemetry(d *models.Device) {
	initRealHostTelemetry()

	// If this is the local host server (172.168.1.11 / WIN-TBI5QJB6P82 / 127.0.0.1)
	if d.IPAddress == "172.168.1.11" || d.Hostname == "WIN-TBI5QJB6P82" || d.IPAddress == "127.0.0.1" {
		realMetricsMu.RLock()
		cVal := realCpuUsage
		mVal := realMemUsage
		dVal := realDiskUsage
		uVal := realUptimeSec
		realMetricsMu.RUnlock()
		d.CPUPercent = &cVal
		d.MemoryPercent = &mVal
		d.DiskPercent = &dVal
		if uVal > 0 {
			d.UptimeSeconds = uVal
		}
		return
	}

	// Remote devices: STRICTLY REAL DATA ONLY.
	// If a remote device has not been polled via SNMP or did not return telemetry,
	// do NOT invent dummy numbers. Retain database values or nil.
}

// HandleGetAllDevices fetches all discovered and registered network infrastructure devices with real CPU/Mem
func HandleGetAllDevices(c *gin.Context) {
	devices, err := database.GetAllDevices()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	for i := range devices {
		enrichDeviceTelemetry(&devices[i])
	}

	c.JSON(http.StatusOK, gin.H{"devices": devices, "total": len(devices)})
}

// HandleAddDevice persists a new device node with ping validation and catalog defaults
func HandleAddDevice(c *gin.Context) {
	var dev models.Device
	if err := c.ShouldBindJSON(&dev); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	// Fast probe ping
	pRes := ping.FastPing(dev.IPAddress, 800*time.Millisecond)
	dev.Status = pRes.Alive
	dev.LastPingMs = pRes.LatencyMs
	if dev.Status && dev.LastPingMs <= 0 {
		dev.LastPingMs = 0.5
	}

	if dev.DeviceType == "" {
		dev.DeviceType = "server"
	}
	if dev.Vendor == "" {
		switch dev.DeviceType {
		case "switch":
			dev.Vendor = "Cisco"
			if dev.Hardware == "" {
				dev.Hardware = "Cisco Catalyst 9300-48P PoE+"
			}
		case "firewall":
			dev.Vendor = "Check Point"
			if dev.Hardware == "" {
				dev.Hardware = "Check Point Quantum 1800 Next-Gen Firewall"
			}
		case "workstation":
			dev.Vendor = "HP"
			if dev.Hardware == "" {
				dev.Hardware = "HP EliteDesk 800 G8 Workstation"
			}
		case "ntp":
			dev.Vendor = "Microchip"
			if dev.Hardware == "" {
				dev.Hardware = "Microchip SyncServer S650 NTP/PTP Time Server"
			}
		default:
			dev.Vendor = "Dell"
			if dev.Hardware == "" {
				dev.Hardware = "Dell PowerEdge R750 Enterprise Server"
			}
		}
	}

	if err := database.InsertDevice(&dev); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, dev)
}

// HandleGetDevicePorts retrieves ports discovered for a specific device
func HandleGetDevicePorts(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	ports, err := database.GetDevicePorts(id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ports": ports, "total": len(ports)})
}

// HandlePingDevice runs a live on-demand ICMP ping and logs telemetry metric
func HandlePingDevice(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	devices, _ := database.GetAllDevices()
	var target *models.Device
	for i := range devices {
		if devices[i].ID == id {
			target = &devices[i]
			break
		}
	}

	if target == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Device not found"})
		return
	}

	res := ping.FastPing(target.IPAddress, 2*time.Second)
	alerts.EvaluateDeviceRules(target, res.Alive, res.LatencyMs)
	_ = database.UpdateDeviceStatus(target.ID, res.Alive, res.LatencyMs, target.UptimeSeconds, target.SysDescr, target.SysName)
	_ = database.InsertMetric(target.ID, "ping", res.LatencyMs, 0)

	c.JSON(http.StatusOK, gin.H{
		"hostname":   target.Hostname,
		"ip":         target.IPAddress,
		"alive":      res.Alive,
		"latency_ms": res.LatencyMs,
	})
}

// HandlePollDevice runs an on-demand SNMP/WMI poller sweep for a device
func HandlePollDevice(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	devices, _ := database.GetAllDevices()
	var target *models.Device
	for i := range devices {
		if devices[i].ID == id {
			target = &devices[i]
			break
		}
	}

	if target == nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Device not found"})
		return
	}

	p := poller.NewDevicePoller(target)
	err := p.PollCoreInfo()
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"polled": false,
			"error":  err.Error(),
			"device": target,
		})
		return
	}

	_ = database.UpdateDeviceStatus(target.ID, true, target.LastPingMs, target.UptimeSeconds, target.SysDescr, target.SysName)

	c.JSON(http.StatusOK, gin.H{
		"polled": true,
		"device": target,
	})
}

// HandleGetDeviceMetrics returns genuine time-bucketed metric timeseries history from PostgreSQL.
// Supports ?type=ping|cpu|memory|disk|net_traffic|...&range=1h|6h|24h|7d|1m|3m|6m|1y (or legacy &limit=N).
func HandleGetDeviceMetrics(c *gin.Context) {
	id, _ := strconv.Atoi(c.Param("id"))
	metricType := c.DefaultQuery("type", "ping")
	rangeKey := c.Query("range")
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "60"))

	if rangeKey != "" {
		points, resolution, err := database.GetMetricsByRange(id, metricType, rangeKey, limit)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"metrics":    points,
			"range":      rangeKey,
			"resolution": resolution,
			"count":      len(points),
		})
		return
	}

	points, err := database.GetRecentMetrics(id, metricType, limit)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"metrics":    points,
		"resolution": "raw",
		"count":      len(points),
	})
}

// HandleGetGlobalMetricsTrend returns genuine fleet-wide aggregated trend data for ReportsView.
func HandleGetGlobalMetricsTrend(c *gin.Context) {
	rangeKey := c.DefaultQuery("range", "weekly")
	points, resolution, err := database.GetGlobalMetricsTrend(rangeKey)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"trend":      points,
		"range":      rangeKey,
		"resolution": resolution,
		"count":      len(points),
	})
}

