package main

import (
	"fmt"
	"time"

	"github.com/gosnmp/gosnmp"
)

func main() {
	targets := []string{"172.168.1.1", "172.168.1.31", "172.168.1.30", "172.168.1.102"}

	for _, ip := range targets {
		params := &gosnmp.GoSNMP{
			Target:    ip,
			Port:      161,
			Community: "public",
			Version:   gosnmp.Version2c,
			Timeout:   1500 * time.Millisecond,
			Retries:   1,
		}

		if err := params.Connect(); err != nil {
			fmt.Printf("[-] %s: Connect error: %v\n", ip, err)
			continue
		}

		fmt.Printf("\n=== Querying %s ===\n", ip)

		// 1. sysDescr
		res, err := params.Get([]string{"1.3.6.1.2.1.1.1.0", "1.3.6.1.2.1.1.5.0"})
		if err == nil {
			for _, v := range res.Variables {
				if b, ok := v.Value.([]byte); ok {
					fmt.Printf("  Sys: %s\n", string(b))
				}
			}
		} else {
			fmt.Printf("  sysDescr get failed: %v\n", err)
		}

		// 2. Walk ipAdEntAddr (1.3.6.1.2.1.4.20.1.1) to find all assigned IPs (WAN/LAN)
		err = params.Walk("1.3.6.1.2.1.4.20.1.1", func(pdu gosnmp.SnmpPDU) error {
			if str, ok := pdu.Value.(string); ok {
				fmt.Printf("  Interface IP: %s\n", str)
			} else {
				fmt.Printf("  Interface IP (raw): %v\n", pdu.Value)
			}
			return nil
		})
		if err != nil {
			fmt.Printf("  Walk IP table failed: %v\n", err)
		}

		params.Conn.Close()
	}
}
