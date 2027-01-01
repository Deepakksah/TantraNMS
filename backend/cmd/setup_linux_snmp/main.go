package main

import (
	"fmt"
	"log"
	"net"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"
)

type LinuxHost struct {
	IP   string
	User string
	Pass string
}

func main() {
	hosts := []LinuxHost{
		{IP: "172.168.1.17", User: "root", Pass: "Syn@1982#"},
		{IP: "172.168.1.18", User: "root", Pass: "Syn@1982#"},
		{IP: "172.168.1.19", User: "root", Pass: "Syn@1982#"},
		{IP: "172.168.1.20", User: "root", Pass: "Syn@1982#"},
		{IP: "172.168.1.21", User: "root", Pass: "Syn@1982#"},
	}

	for _, h := range hosts {
		fmt.Printf("\n==================================================\n")
		fmt.Printf("Connecting to Linux node %s as %s...\n", h.IP, h.User)
		fmt.Printf("==================================================\n")

		config := &ssh.ClientConfig{
			User: h.User,
			Auth: []ssh.AuthMethod{
				ssh.Password(h.Pass),
			},
			HostKeyCallback: ssh.InsecureIgnoreHostKey(),
			Timeout:         5 * time.Second,
		}

		client, err := ssh.Dial("tcp", net.JoinHostPort(h.IP, "22"), config)
		if err != nil {
			log.Printf("[-] SSH connection failed to %s: %v\n", h.IP, err)
			continue
		}

		runCmd := func(cmd string) (string, error) {
			session, err := client.NewSession()
			if err != nil {
				return "", err
			}
			defer session.Close()
			out, err := session.CombinedOutput(cmd)
			return string(out), err
		}

		// 1. Check hostname and OS
		osInfo, _ := runCmd("cat /etc/os-release | grep -E '^(PRETTY_NAME|ID)='")
		hName, _ := runCmd("hostname")
		fmt.Printf("[+] Node %s (%s) OS: %s\n", h.IP, strings.TrimSpace(hName), strings.TrimSpace(osInfo))

		// 2. Install SNMP daemon
		fmt.Printf("[+] Installing / ensuring snmpd on %s...\n", h.IP)
		if strings.Contains(strings.ToLower(osInfo), "ubuntu") || strings.Contains(strings.ToLower(osInfo), "debian") {
			_, _ = runCmd("DEBIAN_FRONTEND=noninteractive apt-get update -y && apt-get install -y snmpd")
		} else {
			_, _ = runCmd("yum install -y net-snmp net-snmp-utils || dnf install -y net-snmp net-snmp-utils")
		}

		// 3. Configure /etc/snmp/snmpd.conf
		cfgCmd := `cat << 'EOF' > /etc/snmp/snmpd.conf
agentAddress udp:161
rocommunity public 172.168.1.0/24
rocommunity public 127.0.0.1
rocommunity public default
sysLocation "Server Rack / Datacenter"
sysContact "admin@tantranms.com"
EOF`
		_, err = runCmd(cfgCmd)
		if err != nil {
			fmt.Printf("[-] Failed to write snmpd.conf: %v\n", err)
		}

		// 4. Enable and restart snmpd
		out, err := runCmd("systemctl enable snmpd 2>&1; systemctl restart snmpd 2>&1; systemctl status snmpd | head -n 5")
		fmt.Printf("[+] SNMP Service on %s:\n%s\n", h.IP, out)

		client.Close()
	}
}

