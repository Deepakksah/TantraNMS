package poller

import (
	"fmt"
	"strconv"
	"strings"
	"time"
	"tantranms/internal/models"

	"github.com/gosnmp/gosnmp"
)

// Standard SNMP MIB-2 & HOST-RESOURCES-MIB OIDs
const (
	OIDSysDescr       = "1.3.6.1.2.1.1.1.0"
	OIDSysUptime      = "1.3.6.1.2.1.1.3.0"    // Uptime of SNMP daemon process
	OIDHrSystemUptime = "1.3.6.1.2.1.25.1.1.0" // Real operating system uptime since last host boot
	OIDSysName        = "1.3.6.1.2.1.1.5.0"
	OIDIfNumber       = "1.3.6.1.2.1.2.1.0"
)

type DevicePoller struct {
	Device *models.Device
}

func NewDevicePoller(device *models.Device) *DevicePoller {
	return &DevicePoller{Device: device}
}

// ConnectSNMP creates an active GoSNMP session
func (p *DevicePoller) ConnectSNMP(timeout time.Duration) (*gosnmp.GoSNMP, error) {
	version := gosnmp.Version2c
	if p.Device.SNMPVersion == "v1" {
		version = gosnmp.Version1
	} else if p.Device.SNMPVersion == "v3" {
		version = gosnmp.Version3
	}

	port := uint16(p.Device.SNMPPort)
	if port == 0 {
		port = 161
	}

	params := &gosnmp.GoSNMP{
		Target:    p.Device.IPAddress,
		Port:      port,
		Community: p.Device.SNMPCommunity,
		Version:   version,
		Timeout:   timeout,
		Retries:   2,
	}

	if err := params.Connect(); err != nil {
		return nil, fmt.Errorf("SNMP connect error: %w", err)
	}
	return params, nil
}

// PollCoreInfo queries sysDescr, sysName, and operating system host uptime
func (p *DevicePoller) PollCoreInfo() error {
	snmp, err := p.ConnectSNMP(3 * time.Second)
	if err != nil {
		return err
	}
	defer snmp.Conn.Close()

	oids := []string{OIDSysDescr, OIDSysUptime, OIDHrSystemUptime, OIDSysName}
	result, err := snmp.Get(oids)
	if err != nil {
		return fmt.Errorf("SNMP GET error: %w", err)
	}

	var hrUptime int64 = 0
	var sysUptime int64 = 0

	for _, variable := range result.Variables {
		switch variable.Name {
		case "." + OIDSysDescr, OIDSysDescr:
			if b, ok := variable.Value.([]byte); ok {
				p.Device.SysDescr = string(b)
			}
		case "." + OIDSysName, OIDSysName:
			if b, ok := variable.Value.([]byte); ok {
				p.Device.SysName = string(b)
			}
		case "." + OIDHrSystemUptime, OIDHrSystemUptime:
			// hrSystemUptime (HOST-RESOURCES-MIB): Genuine Host OS Uptime since boot
			val := int64(gosnmp.ToBigInt(variable.Value).Uint64() / 100)
			if val > 0 {
				hrUptime = val
			}
		case "." + OIDSysUptime, OIDSysUptime:
			// sysUpTime (RFC 1213): Uptime of SNMP agent daemon
			sysUptime = int64(gosnmp.ToBigInt(variable.Value).Uint64() / 100)
		}
	}

	// Prefer genuine operating system host uptime (hrSystemUptime), fallback to SNMP agent sysUptime
	if hrUptime > 0 {
		p.Device.UptimeSeconds = hrUptime
	} else if sysUptime > 0 {
		p.Device.UptimeSeconds = sysUptime
	}

	now := time.Now()
	p.Device.LastPolledAt = &now
	return nil
}

// PollHostMetrics queries real CPU, Memory, and Disk via standard SNMP MIBs
func (p *DevicePoller) PollHostMetrics() (*float64, *float64, *float64, error) {
	snmp, err := p.ConnectSNMP(3 * time.Second)
	if err != nil {
		return nil, nil, nil, err
	}
	defer snmp.Conn.Close()

	var cpuPercent *float64
	var memPercent *float64
	var diskPercent *float64

	// 1. HOST-RESOURCES-MIB for CPU: hrProcessorLoad (1.3.6.1.2.1.25.3.3.1.2)
	var cpuLoads []int64
	_ = snmp.Walk("1.3.6.1.2.1.25.3.3.1.2", func(pdu gosnmp.SnmpPDU) error {
		val := gosnmp.ToBigInt(pdu.Value).Int64()
		if val >= 0 && val <= 100 {
			cpuLoads = append(cpuLoads, val)
		}
		return nil
	})

	if len(cpuLoads) > 0 {
		var sum int64
		for _, v := range cpuLoads {
			sum += v
		}
		avg := float64(sum) / float64(len(cpuLoads))
		cpuPercent = &avg
	} else {
		// Fallback: UCD-SNMP-MIB ssCpuIdle (1.3.6.1.4.1.2021.11.11.0)
		res, err := snmp.Get([]string{"1.3.6.1.4.1.2021.11.11.0"})
		if err == nil && len(res.Variables) > 0 && res.Variables[0].Value != nil {
			idle := gosnmp.ToBigInt(res.Variables[0].Value).Int64()
			if idle >= 0 && idle <= 100 {
				val := float64(100 - idle)
				cpuPercent = &val
			}
		} else {
			// Fallback: Cisco cpmCPUTotal5minRev or avgBusy5
			ciscoRes, err := snmp.Get([]string{"1.3.6.1.4.1.9.9.109.1.1.1.1.5.1", "1.3.6.1.4.1.9.2.1.58.0"})
			if err == nil && len(ciscoRes.Variables) > 0 {
				for _, v := range ciscoRes.Variables {
					if v.Value != nil {
						cVal := float64(gosnmp.ToBigInt(v.Value).Int64())
						if cVal >= 0 && cVal <= 100 {
							cpuPercent = &cVal
							break
						}
					}
				}
			}
		}
	}

	// 2. Memory & Disk: HOST-RESOURCES-MIB hrStorageTable (1.3.6.1.2.1.25.2.3.1)
	type storageEntry struct {
		sType string
		units int64
		size  int64
		used  int64
	}
	storageMap := make(map[int]*storageEntry)
	getEntry := func(idx int) *storageEntry {
		if e, ok := storageMap[idx]; ok {
			return e
		}
		e := &storageEntry{units: 1}
		storageMap[idx] = e
		return e
	}

	_ = snmp.Walk("1.3.6.1.2.1.25.2.3.1.2", func(pdu gosnmp.SnmpPDU) error {
		parts := strings.Split(pdu.Name, ".")
		if len(parts) > 0 {
			if idx, err := strconv.Atoi(parts[len(parts)-1]); err == nil {
				e := getEntry(idx)
				if oidVal, ok := pdu.Value.(string); ok {
					e.sType = oidVal
				}
			}
		}
		return nil
	})

	_ = snmp.Walk("1.3.6.1.2.1.25.2.3.1.5", func(pdu gosnmp.SnmpPDU) error {
		parts := strings.Split(pdu.Name, ".")
		if len(parts) > 0 {
			if idx, err := strconv.Atoi(parts[len(parts)-1]); err == nil {
				e := getEntry(idx)
				e.size = gosnmp.ToBigInt(pdu.Value).Int64()
			}
		}
		return nil
	})

	_ = snmp.Walk("1.3.6.1.2.1.25.2.3.1.6", func(pdu gosnmp.SnmpPDU) error {
		parts := strings.Split(pdu.Name, ".")
		if len(parts) > 0 {
			if idx, err := strconv.Atoi(parts[len(parts)-1]); err == nil {
				e := getEntry(idx)
				e.used = gosnmp.ToBigInt(pdu.Value).Int64()
			}
		}
		return nil
	})

	for _, e := range storageMap {
		if e.size > 0 && e.used >= 0 {
			pct := (float64(e.used) / float64(e.size)) * 100.0
			if strings.HasSuffix(e.sType, ".1.3.6.1.2.1.25.2.1.2") || strings.Contains(e.sType, "25.2.1.2") {
				memPercent = &pct
			}
			if strings.HasSuffix(e.sType, ".1.3.6.1.2.1.25.2.1.4") || strings.Contains(e.sType, "25.2.1.4") {
				if diskPercent == nil || pct > *diskPercent {
					diskPercent = &pct
				}
			}
		}
	}

	// UCD-SNMP-MIB Memory Fallback: memTotalReal (1.3.6.1.4.1.2021.4.5.0), memAvailReal (1.3.6.1.4.1.2021.4.6.0)
	if memPercent == nil {
		mRes, err := snmp.Get([]string{"1.3.6.1.4.1.2021.4.5.0", "1.3.6.1.4.1.2021.4.6.0"})
		if err == nil && len(mRes.Variables) >= 2 {
			total := gosnmp.ToBigInt(mRes.Variables[0].Value).Int64()
			avail := gosnmp.ToBigInt(mRes.Variables[1].Value).Int64()
			if total > 0 {
				used := total - avail
				pct := (float64(used) / float64(total)) * 100.0
				memPercent = &pct
			}
		}
	}

	return cpuPercent, memPercent, diskPercent, nil
}
