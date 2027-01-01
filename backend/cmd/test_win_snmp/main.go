package main

import (
	"fmt"
	"log"
	"time"

	"github.com/gosnmp/gosnmp"
)

func main() {
	ips := []string{"172.168.1.12", "172.168.1.13", "172.168.1.14"}

	for _, ip := range ips {
		params := &gosnmp.GoSNMP{
			Target:    ip,
			Port:      161,
			Community: "public",
			Version:   gosnmp.Version2c,
			Timeout:   2 * time.Second,
			Retries:   1,
		}

		err := params.Connect()
		if err != nil {
			log.Printf("[-] Connect failed for %s: %v\n", ip, err)
			continue
		}

		oids := []string{"1.3.6.1.2.1.1.1.0", "1.3.6.1.2.1.1.5.0"}
		res, err := params.Get(oids)
		if err != nil {
			log.Printf("[-] SNMP GET failed for %s: %v\n", ip, err)
			params.Conn.Close()
			continue
		}

		fmt.Printf("[+] SNMP SUCCESS Windows %s:\n", ip)
		for _, v := range res.Variables {
			switch v.Type {
			case gosnmp.OctetString:
				fmt.Printf("    OID %s = %s\n", v.Name, string(v.Value.([]byte)))
			default:
				fmt.Printf("    OID %s = %v\n", v.Name, v.Value)
			}
		}
		params.Conn.Close()
	}
}
