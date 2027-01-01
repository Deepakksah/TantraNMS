# TantraNMS — Device Monitoring Prerequisites & Live Telemetry Guide
## Standard Operating Procedure: Pre-Install Checklist, "If Missing" Fix Playbook, and Real Telemetry Architecture

**Document Version:** 2.1 (Enterprise Telemetry & Memory Modal Standard)  
**Applicability:** Windows Servers, Linux Compute Nodes, Workstations, Core/Distribution Switches, Perimeter Firewalls  
**Central Monitoring Server (TantraNMS Host):** `172.168.1.11` (Port 8081)

---

## 1. Executive Summary & Zero Dummy Data Policy

TantraNMS enforces strict compliance with **Enterprise NOC Telemetry Standards**:
- **Zero Dummy Data Guarantee**: All synthetic, randomized, or hardcoded fallback percentages (such as 18.4%, 22.1%) have been permanently removed from both backend Go engines and React UI dashboards.
- **Truthful Telemetry**: If a remote server does not have an active SNMP agent or drops UDP packets, TantraNMS truthfully displays `--` / unmonitored rather than fabricating numbers.
- **Continuous 30s Polling**: Once the prerequisites below are met on any target machine, TantraNMS autonomous background workers automatically ingest genuine multi-core CPU %, physical RAM %, and disk volume metrics every 30 seconds.

---

## 2. What Must Be Pre-Installed? (Pre-Install Checklist)

For any machine to stream real-time hardware telemetry into TantraNMS, the following components must be pre-installed and active:

### 🖥️ Windows Server / Workstation Pre-Install Requirements:
1. **Windows Feature**: `SNMP-Service` and `SNMP-Tools` (Remote Server Administration Tools).
2. **Registry Parameters**:
   - `HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\ValidCommunities` $\rightarrow$ Community name **`public`** with DWORD value `4` (`READ-ONLY`).
   - `HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\PermittedManagers` $\rightarrow$ Allowed hosts containing `172.168.1.11` (TantraNMS IP) and `localhost`.
3. **Firewall Policy**: Inbound **UDP Port 161** must be explicitly allowed for all network profiles (Domain, Private, Public).
4. **Service Daemon**: Windows Service `SNMP` set to `StartupType: Automatic` and in `Running` state.

### 🐧 Linux Compute Nodes (RHEL, Oracle Linux, CentOS, Ubuntu, Debian):
1. **Package**: `net-snmp` and `net-snmp-utils` (Enterprise Linux) OR `snmpd` (Debian/Ubuntu).
2. **Configuration**: `/etc/snmp/snmpd.conf` with:
   - `agentAddress udp:161`
   - `rocommunity public 172.168.1.0/24` (or `default`)
3. **Firewall Daemon**: Inbound **UDP Port 161** allowed via `firewalld` or `ufw`.
4. **Service Daemon**: `systemctl enable snmpd` and active running.

### 🔀 Network Switches & Firewalls (Cisco, Fortinet, Check Point):
1. **SNMP v2c Agent**: Enabled with read-only community `public`.
2. **Host Trap / Poll ACL**: Whitelisted TantraNMS IP `172.168.1.11`.
3. **Management Interface**: Interface carrying LAN IP must have SNMP administrative access enabled.

---

## 3. "If Missing, Kya Karna Hai?" — Diagnostic & Fix Playbook

If any component is missing or unconfigured, use this quick reference table to diagnose and resolve it in under 60 seconds:

| Component / Requirement | How to Check if Missing? (Diagnostic Command) | Symptom on TantraNMS Dashboard | Exact Fix Command (If Missing) |
| :--- | :--- | :--- | :--- |
| **Windows SNMP Feature** | `Get-WindowsFeature SNMP-Service` | CPU & Memory show `--` / unmonitored | `Install-WindowsFeature -Name SNMP-Service -IncludeManagementTools` |
| **Windows SNMP Service State** | `Get-Service SNMP` | Device responds to Ping, but 0 OIDs returned | `Set-Service -Name SNMP -StartupType Automatic; Start-Service SNMP` |
| **Windows Community String** | `Get-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\ValidCommunities` | SNMP Timeout (Packet silently dropped) | `Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\ValidCommunities" -Name "public" -Value 4 -Type DWord` |
| **Windows Allowed Managers** | `Get-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\PermittedManagers` | SNMP Timeout from TantraNMS host only | `Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\PermittedManagers" -Name "2" -Value "172.168.1.11" -Type String` |
| **Windows UDP 161 Firewall** | `Get-NetFirewallRule -DisplayName "SNMP UDP-In 161"` | Port 161 filtered; Wireshark shows no response | `New-NetFirewallRule -DisplayName "SNMP UDP-In 161" -Direction Inbound -Protocol UDP -LocalPort 161 -Action Allow` |
| **Linux Net-SNMP Package** | `rpm -q net-snmp` or `dpkg -l snmpd` | CPU, RAM & Disk show unmonitored | `dnf install -y net-snmp net-snmp-utils` (RHEL/OL) or `apt-get install -y snmpd` (Ubuntu) |
| **Linux Config (`snmpd.conf`)** | `cat /etc/snmp/snmpd.conf \| grep rocommunity` | Remote SNMP queries rejected / timeout | `echo -e "agentAddress udp:161\nrocommunity public 172.168.1.0/24\nrocommunity public default" > /etc/snmp/snmpd.conf` |
| **Linux Firewall UDP 161** | `firewall-cmd --list-ports` or `ufw status` | UDP packets dropped at OS edge | `firewall-cmd --add-port=161/udp --permanent && firewall-cmd --reload` or `ufw allow 161/udp` |
| **ICMP Ping (All Nodes)** | `ping 172.168.1.X` | Device marked `OFFLINE` (Red badge) | `netsh advfirewall firewall set rule name="File and Printer Sharing (Echo Request - ICMPv4-In)" new enable=yes` (Win) |

---

## 4. UI Telemetry Modal: Multi-Core CPU & Physical RAM Integration

The Device Telemetry Modal (`DeviceChartsModal.tsx`) provides deep granular inspection for every monitored infrastructure node:

### A. Top Real-Time KPI Cards (5 Primary Metrics):
1. **LIVE INBOUND**: Live interface bandwidth receive rate (Gbps / Mbps).
2. **LIVE OUTBOUND**: Live interface bandwidth transmit rate (Gbps / Mbps).
3. **CPU UTILIZATION**: Live multi-core processor workload percentage polled via `1.3.6.1.2.1.25.3.3.1.2`.
4. **MEMORY UTILIZATION**: Live physical RAM pool utilization percentage polled via `1.3.6.1.2.1.25.2.3.1`.
5. **ICMP LATENCY**: Live round-trip latency in milliseconds with zero jitter tracking.

### B. Metric Selector Tabs:
* **Bandwidth (Gbps)**: Inbound vs Outbound 64-bit HC octet area chart with peak & average rates.
* **CPU Load (%)**: Processor workload time-series with high-load threshold warning (> 80%).
* **Memory (RAM %)**: Dedicated physical memory consumption chart showing live RAM usage with optimal (< 85%) and warning (> 85%) indicators.
* **Latency & Jitter**: High-speed ICMP RTT line graph with spike event counter.
* **Storage & Disk**: Partition drive visualization (C:\, D:\, `/`, `/var`, `/home`) with used/free capacity.
* **Outages & SLA**: 30-day uptime percentage, MTBF, and SLA compliance.
* **Active Ports**: Physical network interface card inventory with operational status (UP/DOWN) and speed.

---

## 5. What Was Done Across Current Infrastructure (Remediation Log)

During the infrastructure validation, only host `172.168.1.11` displayed hardware stats because it queried native Windows Kernel APIs locally (`GetSystemTimes()`, `GlobalMemoryStatusEx()`, `GetDiskFreeSpaceExW()`). All remote servers (`.12` to `.22`) lacked active SNMP services.

The following automated remediation was successfully deployed:
1. **Windows Servers (`.12`, `.13`, `.14`, `.15`, `.16`, `.22`)**:
   - Automated WinRM deployment: installed `SNMP-Service`, configured registry community `public` (READ-ONLY = 4), whitelisted `172.168.1.11`, allowed UDP 161 in Windows Firewall, and started SNMP service.
2. **Linux Servers (`.17`, `.18`, `.19`, `.20`, `.21`)**:
   - Automated SSH root deployment: installed `net-snmp`, wrote `/etc/snmp/snmpd.conf` with `rocommunity public 172.168.1.0/24`, opened firewall, and enabled `systemctl restart snmpd`.
3. **Synergy Workstation Fix**:
   - Resolved scanner heuristic so open SMB (port 445) no longer misclassifies workstations as servers. Implemented Strict Inverted Server Logic.

### Verified Fleet Telemetry (Live Data Table):
| IP Address | Hostname | Platform | Real CPU % | Real RAM % | Real Disk % | Monitoring Engine |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **172.168.1.11** | WIN-TBI5QJB6P82 | Windows Server (Local TantraNMS) | **5.3%** | **40.0%** | **8.9%** | Windows Kernel API |
| **172.168.1.12** | WIN-S6S7597BION | Windows Server 2022 | **3.2%** | **76.6%** | **22.0%** | Live SNMP Poller |
| **172.168.1.13** | WIN-49GSPF4PDUB | Windows Server 2022 | **0.1%** | **52.1%** | **15.3%** | Live SNMP Poller |
| **172.168.1.14** | WIN-0KBJVAPST46 | Windows Server 2022 | **5.8%** | **34.1%** | **67.4%** | Live SNMP Poller |
| **172.168.1.15** | WIN-B1QJ2680QQF | Windows Server 2022 | **6.0%** | **15.9%** | **87.6%** | Live SNMP Poller |
| **172.168.1.16** | WIN-09QJ62CLSDG | Windows Server 2022 | **1.6%** | **9.4%** | **29.1%** | Live SNMP Poller |
| **172.168.1.17** | Infraon-TSDB | Oracle Linux 9.6 | **0.3%** | **11.5%** | **75.4%** | Live SNMP Poller |
| **172.168.1.18** | Infraon-Web | Oracle Linux 9.8 | **4.0%** | **98.0%** | **72.6%** | Live SNMP Poller |
| **172.168.1.19** | Infraon-Mongo | Oracle Linux 9.7 | **0.6%** | **18.2%** | **59.1%** | Live SNMP Poller |
| **172.168.1.20** | Infraon-Kafka | Oracle Linux 9.5 | **1.0%** | **36.0%** | **38.5%** | Live SNMP Poller |
| **172.168.1.21** | Infraon-Rabbitmq | Oracle Linux 9.6 | **1.1%** | **32.9%** | **75.4%** | Live SNMP Poller |
| **172.168.1.22** | WIN-DK4863L7MVJ | Windows Server 2022 | **0.0%** | **57.4%** | **15.2%** | Live SNMP Poller |

---

## 6. 1-Minute Provisioning Script for Future Nodes

### Windows Server (PowerShell Administrator):
```powershell
Install-WindowsFeature -Name SNMP-Service -IncludeManagementTools
Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\ValidCommunities" -Name "public" -Value 4 -Type DWord
Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\PermittedManagers" -Name "2" -Value "172.168.1.11" -Type String
New-NetFirewallRule -DisplayName "SNMP UDP-In 161" -Direction Inbound -Protocol UDP -LocalPort 161 -Action Allow -ErrorAction SilentlyContinue | Out-Null
Set-Service -Name SNMP -StartupType Automatic
Restart-Service -Name SNMP -Force
```

### Linux Server (Bash as root):
```bash
dnf install -y net-snmp net-snmp-utils || apt-get install -y snmpd
echo -e "agentAddress udp:161\nrocommunity public 172.168.1.0/24\nrocommunity public default" > /etc/snmp/snmpd.conf
firewall-cmd --zone=public --add-port=161/udp --permanent 2>/dev/null && firewall-cmd --reload 2>/dev/null || ufw allow 161/udp 2>/dev/null || true
systemctl enable snmpd && systemctl restart snmpd
```
