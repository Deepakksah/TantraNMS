package main

import (
	"fmt"
	"sort"
	"sync"
	"tantranms/internal/models"
	"tantranms/internal/poller"
)

type DeviceResult struct {
	IP   string
	Host string
	CPU  string
	RAM  string
	Disk string
	Err  string
}

func main() {
	ips := []string{
		"172.168.1.12", "172.168.1.13", "172.168.1.14", "172.168.1.15", "172.168.1.16",
		"172.168.1.17", "172.168.1.18", "172.168.1.19", "172.168.1.20", "172.168.1.21",
		"172.168.1.22",
	}

	var results []DeviceResult
	var mu sync.Mutex
	var wg sync.WaitGroup

	for _, ip := range ips {
		wg.Add(1)
		go func(targetIP string) {
			defer wg.Done()
			d := &models.Device{
				IPAddress:     targetIP,
				SNMPPort:      161,
				SNMPCommunity: "public",
				SNMPVersion:   "v2c",
			}
			p := poller.NewDevicePoller(d)
			_ = p.PollCoreInfo()
			cpu, mem, disk, err := p.PollHostMetrics()

			res := DeviceResult{
				IP:   targetIP,
				Host: d.SysName,
				CPU:  "--",
				RAM:  "--",
				Disk: "--",
			}

			if err != nil {
				res.Err = err.Error()
			} else {
				if cpu != nil {
					res.CPU = fmt.Sprintf("%.1f%%", *cpu)
				}
				if mem != nil {
					res.RAM = fmt.Sprintf("%.1f%%", *mem)
				}
				if disk != nil {
					res.Disk = fmt.Sprintf("%.1f%%", *disk)
				}
			}

			if res.Host == "" {
				res.Host = targetIP
			}

			mu.Lock()
			results = append(results, res)
			mu.Unlock()
		}(ip)
	}

	wg.Wait()

	sort.Slice(results, func(i, j int) bool {
		return results[i].IP < results[j].IP
	})

	fmt.Println("==========================================================================================")
	fmt.Printf("%-16s %-20s %-10s %-10s %-10s %s\n", "IP Address", "Hostname", "CPU %", "RAM %", "Disk %", "Status")
	fmt.Println("==========================================================================================")
	for _, r := range results {
		status := "OK (Live SNMP)"
		if r.Err != "" {
			status = "Error: " + r.Err
		}
		fmt.Printf("%-16s %-20s %-10s %-10s %-10s %s\n", r.IP, r.Host, r.CPU, r.RAM, r.Disk, status)
	}
	fmt.Println("==========================================================================================")
}
