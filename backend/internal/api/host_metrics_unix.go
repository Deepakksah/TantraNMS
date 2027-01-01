//go:build !windows

package api

import (
	"os"
	"strconv"
	"strings"
	"syscall"
	"time"
	"tantranms/internal/database"
)

func readUnixUptime() int64 {
	b, err := os.ReadFile("/proc/uptime")
	if err != nil {
		return 0
	}
	fields := strings.Fields(string(b))
	if len(fields) == 0 {
		return 0
	}
	sec, err := strconv.ParseFloat(fields[0], 64)
	if err != nil {
		return 0
	}
	return int64(sec)
}

func readUnixMemPct() float64 {
	b, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return 0
	}
	var total, avail float64
	for _, line := range strings.Split(string(b), "\n") {
		if strings.HasPrefix(line, "MemTotal:") {
			f := strings.Fields(line)
			if len(f) >= 2 {
				total, _ = strconv.ParseFloat(f[1], 64)
			}
		} else if strings.HasPrefix(line, "MemAvailable:") {
			f := strings.Fields(line)
			if len(f) >= 2 {
				avail, _ = strconv.ParseFloat(f[1], 64)
			}
		}
	}
	if total <= 0 {
		return 0
	}
	return float64(int(((total-avail)/total)*1000)) / 10.0
}

func readUnixDiskPct() float64 {
	var fs syscall.Statfs_t
	if err := syscall.Statfs("/", &fs); err != nil || fs.Blocks == 0 {
		return 0
	}
	used := fs.Blocks - fs.Bfree
	return float64(int((float64(used)/float64(fs.Blocks))*1000)) / 10.0
}

// initRealHostTelemetry continuously measures actual Linux host Memory, Disk & Uptime via /proc
func initRealHostTelemetry() {
	realMetricsInit.Do(func() {
		go func() {
			for {
				memLoad := readUnixMemPct()
				diskLoad := readUnixDiskPct()
				upSec := readUnixUptime()

				realMetricsMu.Lock()
				realMemUsage = memLoad
				realDiskUsage = diskLoad
				realUptimeSec = upSec
				realMetricsMu.Unlock()

				devices, err := database.GetAllDevices()
				if err == nil {
					for _, dev := range devices {
						if dev.IPAddress == "127.0.0.1" {
							mVal := memLoad
							dVal := diskLoad
							_ = database.UpdateDeviceTelemetry(dev.ID, nil, &mVal, &dVal)
							if upSec > 0 {
								_ = database.UpdateDeviceStatus(dev.ID, true, 0.1, upSec, "", "")
							}
							_ = database.InsertMetric(dev.ID, "memory", mVal, 0)
							_ = database.InsertMetric(dev.ID, "disk", dVal, 0)
							break
						}
					}
				}
				time.Sleep(5 * time.Second)
			}
		}()
	})
}

