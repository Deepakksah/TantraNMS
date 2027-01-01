# TantraNMS — Device Monitoring Prerequisites & Telemetry Enabling Guide
## Enterprise Terms & Conditions for Real-Time Infrastructure Monitoring

---

## 1. Core Telemetry Philosophy: Zero Dummy Data Standard

In compliance with enterprise Network Operations Center (NOC) standards, **TantraNMS enforces a 100% Genuine Telemetry Standard**. 
- **No Synthetic / Dummy Data**: Hardcoded, randomized, or mock numbers are strictly prohibited. 
- **Truthful Display**: If a remote device does not have SNMP enabled, drops UDP packets, or is offline, TantraNMS truthfully displays `--` / unmonitored rather than generating fake percentages.
- **Autonomous Polling**: Once the prerequisites below are met on any target machine, TantraNMS background poller automatically discovers and refreshes live CPU, RAM, and Disk storage metrics every 30 seconds.

---

## 2. Architecture: How TantraNMS Collects Hardware Telemetry

TantraNMS uses a two-tier telemetry acquisition architecture:

| Target Type | Acquisition Protocol | Metrics Gathered | Mechanism / Standard MIBs |
| :--- | :--- | :--- | :--- |
| **Local TantraNMS Host** (`172.168.1.11`) | Native Windows Kernel APIs | CPU %, Physical RAM %, C:\ Disk % | `GetSystemTimes()`, `GlobalMemoryStatusEx()`, `GetDiskFreeSpaceExW()` |
| **Remote Windows Servers** | SNMP v2c / v3 (UDP 161) | Multi-core CPU %, RAM %, Volume Disks | `HOST-RESOURCES-MIB` (`hrProcessorLoad`, `hrStorageTable`) |
| **Remote Linux / Unix Nodes** | SNMP v2c / v3 (UDP 161) | CPU %, Real RAM %, Storage Pools | `HOST-RESOURCES-MIB` + `UCD-SNMP-MIB` (`ssCpuIdle`, `memTotalReal`) |
| **Network Switches / Routers** | SNMP v2c (UDP 161) | CPU %, Backplane Mem, Interface Octets | `CISCO-PROCESS-MIB`, `IF-MIB` (64-bit HC counters) |
| **Firewalls & Gateways** | SNMP v2c / ICMP Ping | CPU %, RAM %, Session Conns, Latency | MIB-2, Vendor Enterprise OIDs |

---

## 3. Remote Windows Server Prerequisites & Configuration

By default, modern Windows Server (2016, 2019, 2022, 2025) has the SNMP service **uninstalled** for security hardening. To allow TantraNMS to gather live CPU, RAM, and Disk metrics, execute the following setup:

### A. 1-Click Automated Setup (PowerShell Admin)
Open **PowerShell (Run as Administrator)** on the remote Windows Server and paste:

```powershell
# 1. Install SNMP Service and Tools
Install-WindowsFeature -Name SNMP-Service -IncludeManagementTools

# 2. Configure SNMP Community String 'public' (Read-Only = 4)
$regPath = "HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\ValidCommunities"
if (!(Test-Path $regPath)) { New-Item -Path $regPath -Force | Out-Null }
Set-ItemProperty -Path $regPath -Name "public" -Value 4 -Type DWord

# 3. Allow TantraNMS Server IP (172.168.1.11) and localhost
$mgrPath = "HKLM:\SYSTEM\CurrentControlSet\Services\SNMP\Parameters\PermittedManagers"
if (!(Test-Path $mgrPath)) { New-Item -Path $mgrPath -Force | Out-Null }
Set-ItemProperty -Path $mgrPath -Name "1" -Value "localhost" -Type String
Set-ItemProperty -Path $mgrPath -Name "2" -Value "172.168.1.11" -Type String
Set-ItemProperty -Path $mgrPath -Name "3" -Value "127.0.0.1" -Type String

# 4. Open UDP Port 161 in Windows Firewall
New-NetFirewallRule -DisplayName "SNMP UDP-In 161" -Direction Inbound -Protocol UDP -LocalPort 161 -Action Allow -ErrorAction SilentlyContinue | Out-Null

# 5. Set Service to Automatic and Restart
Set-Service -Name SNMP -StartupType Automatic
Restart-Service -Name SNMP -Force
Get-Service -Name SNMP | Select-Object Name, Status, StartType
```

### B. Manual GUI Setup (via Server Manager & services.msc)
1. **Install Feature**:
   - Open **Server Manager** -> **Manage** -> **Add Roles and Features**.
   - Navigate to **Features** -> Check **SNMP Service** and **SNMP Tools** -> Click **Install**.
2. **Configure Community & Security**:
   - Press `Win + R` -> type `services.msc` -> press Enter.
   - Right-click **SNMP Service** -> select **Properties**.
   - Click the **Security** tab:
     - Under **Accepted community names**, click **Add** -> Community Name: `public`, Rights: `READ ONLY`.
     - Under **Accept SNMP packets from these hosts**, click **Add** -> Enter `172.168.1.11` (or select *Accept SNMP packets from any host*).
3. **Firewall**: Ensure Inbound rule for UDP Port `161` is allowed.
4. **Restart**: Restart the **SNMP Service**.

---

## 4. Remote Linux Server Prerequisites & Configuration (Ubuntu / Debian / RHEL / Oracle Linux)

By default, Linux distributions do not ship with an active SNMP daemon. Follow these steps based on your distribution:

### A. RHEL / CentOS / Oracle Linux / Rocky / AlmaLinux (Enterprise Linux 8/9)
Run as `root` (or with `sudo`):

```bash
# 1. Install Net-SNMP daemon
yum install -y net-snmp net-snmp-utils || dnf install -y net-snmp net-snmp-utils

# 2. Configure /etc/snmp/snmpd.conf
cat << 'EOF' > /etc/snmp/snmpd.conf
agentAddress udp:161
rocommunity public 172.168.1.0/24
rocommunity public 127.0.0.1
rocommunity public default
sysLocation "Enterprise Datacenter"
sysContact "admin@tantranms.com"
EOF

# 3. Open Firewall Port (if firewalld is active)
firewall-cmd --zone=public --add-port=161/udp --permanent 2>/dev/null || true
firewall-cmd --reload 2>/dev/null || true

# 4. Enable and Restart snmpd
systemctl enable snmpd
systemctl restart snmpd
systemctl status snmpd --no-pager
```

### B. Ubuntu / Debian Linux
Run as `root` (or with `sudo`):

```bash
# 1. Install snmpd
DEBIAN_FRONTEND=noninteractive apt-get update -y && apt-get install -y snmpd

# 2. Configure /etc/snmp/snmpd.conf
cat << 'EOF' > /etc/snmp/snmpd.conf
agentAddress udp:161
rocommunity public 172.168.1.0/24
rocommunity public 127.0.0.1
rocommunity public default
sysLocation "Enterprise Datacenter"
sysContact "admin@tantranms.com"
EOF

# 3. Open UFW Firewall (if active)
ufw allow 161/udp 2>/dev/null || true

# 4. Enable and Restart snmpd
systemctl enable snmpd
systemctl restart snmpd
systemctl status snmpd --no-pager
```

---

## 5. Network Switches, Routers & Firewalls

### A. Cisco IOS / Catalyst / Nexus Switches
In privileged EXEC mode (`config t`):
```text
snmp-server community public RO
snmp-server location Datacenter-Rack
snmp-server contact noc@veracity.com
snmp-server host 172.168.1.11 version 2c public
```

### B. Fortinet FortiGate Firewall
In FortiOS CLI:
```text
config system snmp sysinfo
    set status enable
end
config system snmp community
    edit 1
        set name "public"
        config hosts
            edit 1
                set ip 172.168.1.11 255.255.255.255
            next
        end
    next
end
```
*Note: In Network -> Interfaces, ensure **SNMP** is enabled under Administrative Access for the LAN/Internal interface.*

### C. Check Point Quantum Next-Gen Firewall (GAiA OS)
In Clish:
```text
set snmp agent on
set snmp agent-version any
add snmp community public read-only
add snmp host 172.168.1.11
save config
```

---

## 6. Required Network Ports & Protocol Matrix

Ensure the following ports are open between the **TantraNMS Server (`172.168.1.11`)** and target devices:

| Port | Protocol | Direction | Purpose | Required For |
| :--- | :--- | :--- | :--- | :--- |
| **161** | **UDP** | TantraNMS $\rightarrow$ Device | **SNMP Polling (CPU, RAM, Disk, Ports, Uptime)** | **MANDATORY for all hardware telemetry** |
| **ICMP** | **IP** | TantraNMS $\leftrightarrow$ Device | Ping Latency, Packet Loss & Up/Down Availability | Mandatory for discovery & status |
| **162** | **UDP** | Device $\rightarrow$ TantraNMS | Asynchronous SNMP Traps & Hardware Fault Alerts | Optional (Trap receiver) |
| **5985** | **TCP** | TantraNMS $\rightarrow$ Device | WinRM (Windows Remote Management HTTP) | Remote Windows administration |
| **22** | **TCP** | TantraNMS $\rightarrow$ Device | SSH (Secure Shell) | Remote Linux administration & custom scripts |
| **623** | **UDP** | TantraNMS $\rightarrow$ Device | IPMI 2.0 / RMCP (Out-of-band server BMC power & fans) | Dell iDRAC, HPE iLO, Supermicro |

---

## 7. Verification & Troubleshooting

### How to verify SNMP from the TantraNMS Host
From the TantraNMS server (`172.168.1.11`), you can test SNMP connectivity to any target IP using PowerShell or Go:

```powershell
# 1. Quick UDP port connectivity test
Test-NetConnection -ComputerName 172.168.1.14 -Port 161

# 2. Query TantraNMS live telemetry API
Invoke-RestMethod -Uri "http://127.0.0.1:8081/api/v1/devices" | 
    Select-Object -ExpandProperty devices | 
    Select-Object ip_address, hostname, cpu_percent, memory_percent, disk_percent | 
    Format-Table -AutoSize
```

### Common Issues & Solutions:
1. **`cpu_percent` or `memory_percent` shows empty / `--`**:
   - Verify SNMP Service is in `Running` state on target device (`Get-Service SNMP` or `systemctl status snmpd`).
   - Check if community string matches `public` (case-sensitive).
   - Check if Windows Firewall or Linux iptables is dropping inbound UDP port `161`.
2. **Device shows `OFFLINE`**:
   - Check if ICMP Ping is allowed on the target device's firewall.
   - On Windows Server, run: `netsh advfirewall firewall set rule name="File and Printer Sharing (Echo Request - ICMPv4-In)" new enable=yes`.
3. **Synergy / Workstations getting classified as Server**:
   - System now features **Strict Inverted Server Logic**: Workstations will never be labeled as servers unless enterprise database ports (5432, 1433, 27017, 6379) or server name prefixes are present.

