# TantraNMS — Enterprise Network Management System

[![Go](https://img.shields.io/badge/Go-1.27+-00ADD8?style=flat&logo=go)](https://go.dev)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat&logo=react)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?style=flat&logo=typescript)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat&logo=vite)](https://vite.dev)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-336791?style=flat&logo=postgresql)](https://www.postgresql.org)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**TantraNMS** is a free, open-source, enterprise-grade Network Management & Autonomous Telemetry System designed for Network Operations Centers (NOC), datacenters, ISPs, offices, campuses, and homelabs. It combines a fast **Go** backend engine, **PostgreSQL 18** time-series storage, and an embedded **React + TypeScript** dashboard.

> **Use It On Your Network & Contribute!** Anyone is welcome to deploy TantraNMS on their own network (under the MIT License) — only monitor networks and devices you own or are authorized to manage. Contributions, bug reports, feature requests, and Pull Requests are warmly welcome!

---

## 🌟 Key Architecture & Capabilities

- **High-Performance Go Poller**: Concurrent ICMP fast-ping engine, SNMP v2c/v3 collector, HTTP/HTTPS/SSL/DNS checks, passive Syslog (UDP 514) & SNMP Trap (UDP 162) listeners, and embedded IEEE MAC OUI vendor lookup.
- **PostgreSQL 18 Storage**: Auto-creates the `tantranms` database and schema migrations on startup, with relational topology mapping and partitioned `device_metrics`.
- **Enterprise NOC Feature Suite**: Hardware IPMI/Redfish BMC, NetFlow/IPFIX, Virtualization & Cloud (VMware, Hyper-V, Proxmox, XenServer, Docker/K8s, AWS, Azure, M365), Databases, SAN/NAS Storage Fabric, TTFB Web Waterfalls, Timed Multi-Stage Escalations, 3D Switch Faceplate, and Interactive 42U Rack Wallboards.
- **Flapping Protection & Dependency Suppression**: Hysteresis eliminates alert flapping; automatic alarm suppression for downstream nodes when a parent gateway drops.
- **Interactive NOC Wallboard Studio**: Freeform canvas, 42U rack overlays, speedometer gauges, RAG stoplights, sunburst hierarchy, and public TV wallboard links.
- **JWT Authentication & RBAC**: HMAC-SHA256 tokens (configurable via `JWT_SECRET` in `config.env`) and bcrypt password hashing with SuperAdmin and Operator tiers.
- **Production Windows Service**: Native Windows Service (`TantraNMSService`) running `tantranms-server.exe` with embedded Single Page Application assets.

---

## 🗂️ Project Structure

### 📂 1. Backend (`backend/`, Go module `tantranms`)
```
backend/
├── cmd/
│   ├── server/                     # Main application entry point & Windows Service bootstrapper
│   ├── proxy/                      # Optional HTTP reverse proxy helper
│   ├── setup_linux_snmp/           # Linux SNMP setup helper
│   └── test_*/                     # Diagnostic ping/metrics/SNMP utilities
├── internal/
│   ├── alerts/                     # Incident rules engine, hysteresis, SMTP/SMS notifications
│   ├── api/                        # 18 Domain REST API controllers:
│   │   ├── routes.go               # Gin router, middleware & route grouping
│   │   ├── auth.go                 # Login, registration, session & password flows
│   │   ├── devices.go              # Inventory, ping & polling endpoints
│   │   ├── alerts.go               # Active incidents & resolution
│   │   ├── discovery.go            # CIDR subnet auto-discovery scanner
│   │   ├── personnel.go            # Alert contacts & notification matrix
│   │   ├── settings.go             # System settings & credentials vault
│   │   ├── storage.go              # Disk partitions & storage pools
│   │   ├── users.go                # RBAC user management
│   │   ├── hardware_os.go          # IPMI/Redfish BMC, daemons, AD/patch & NVMe SMART
│   │   ├── virtualization.go       # VMware, Hyper-V, Proxmox, XenServer, Docker/K8s, Cloud
│   │   ├── telecom.go              # NetFlow/IPFIX, VoIP MOS, BGP4 & SNMP traps
│   │   ├── enterprise_apps.go      # SQL sensors, buffer pools, SAN & IoT Modbus
│   │   ├── synthetics.go           # TTFB waterfalls, journeys, DNS/NTP & PACS
│   │   ├── escalations_webhooks.go # Timed escalations, quotas, Teams/Slack webhooks
│   │   ├── enterprise_core.go      # Capacity forecasting, SLA penalties, AI RCA & probes
│   │   ├── mibs.go                 # MIB browser & compiler endpoints
│   │   └── ntp.go                  # NTP server & drift monitoring endpoints
│   ├── auth/                       # JWT generation/validation (reads JWT_SECRET) & bcrypt
│   ├── database/                   # PostgreSQL 18 pool, auto-create tantranms DB, migrations, repo
│   ├── models/                     # Database entities & telemetry structs
│   ├── ping/                       # Raw ICMP fast-ping engine
│   ├── poller/                     # Background SNMP/port/probe/syslog/trap workers
│   ├── scanner/                    # ARP/ICMP discovery & IEEE MAC OUI database
│   ├── service/                    # Windows Service lifecycle (TantraNMSService)
│   └── web/                        # Embedded SPA static assets router (web.go, dist/)
├── migrations/                     # PostgreSQL DDL schemas
├── mibs/                           # Bundled standard MIB files
├── go.mod                          # Go module: tantranms (Go 1.27.0)
└── go.sum
```

### 🎨 2. Frontend (`frontend/src/`, React 19 + TypeScript 7 + Vite 8)
```
frontend/src/
├── assets/                         # Icons & branding assets
├── components/                     # Reusable UI widgets:
│   ├── AddDeviceModal.tsx          # Manual node addition
│   ├── ChangePasswordModal.tsx     # Authenticated password change
│   ├── DeviceChartsModal.tsx       # Sparklines, latency & bandwidth modal
│   ├── ExportButtons.tsx           # 1-click CSV/JSON/PDF export
│   ├── ForgotPasswordModal.tsx     # Password recovery dialog
│   ├── InfrastructureSnapshot.tsx  # Health summary snapshot
│   ├── LoginView.tsx               # Enterprise login screen
│   ├── Navbar.tsx                  # Header bar, counters, theme & audio toggle
│   ├── NetworkDiscoveryModal.tsx   # Live CIDR subnet scanner modal
│   ├── OsBadge.tsx                 # OS platform badges
│   ├── PageHeader.tsx              # Consistent view header
│   ├── PrtgGroupChartsPanel.tsx    # PRTG-style multi-sensor charts
│   ├── Sidebar.tsx                 # Collapsible multi-tier navigation
│   ├── SwitchFaceplate3D.tsx       # Interactive 3D switch port faceplate
│   └── VendorLogo.tsx              # Hardware vendor logos
├── context/                        # Global providers
├── data/                           # Feature registry & fallback profiles
├── utils/                          # Audio alerts, formatters & export helpers
├── types.ts                        # Shared TypeScript interfaces
└── views/                          # Domain view modules:
    ├── inventory/                  # DashboardView, TreeView, DevicesView, PortsView,
    │                               # SensorsView, NtpView, NocWallboardView
    ├── alerts/                     # AlertsView, RoutingView, WirelessView, MplsBillingView
    ├── system/                     # VirtualizationView, ApplicationsView, TopologyView,
    │                               # PollersView, LogsView, SlaQosView, SettingsView
    ├── personnel/                  # AlertContactsView, AlertMatrixView
    └── reports/                    # ReportsView, FeaturesMasterView
```

---

## 📥 Download & Quick Install (Windows)

Grab the latest installers from **[GitHub Releases](https://github.com/Deepakksah/TantraNMS/releases)**:

| Artifact | Best For |
|---|---|
| `TantraNMS-Enterprise-Setup-v2.1.0.exe` | **All-in-One Offline Setup** (bundles PostgreSQL 18 + MSI + self-contained .NET runtime) |
| `TantraNMS-v2.1.0.msi` | **Lightweight MSI** (if PostgreSQL 16/18 is already installed) |
| `TantraNMS-v2.1.0-windows-x64-portable.zip` | **Portable server** (no installer required) |
| `SHA256SUMS.txt` | Verify file integrity with `Get-FileHash` |

---

## 📡 Device Monitoring Prerequisites

See **[DEVICE_MONITORING_PREREQUISITES.md](DEVICE_MONITORING_PREREQUISITES.md)** for full Windows, Linux, and Switch/Firewall SNMP setup instructions.

Quick summary:
- **Local Host**: Direct Windows Kernel APIs (`GetSystemTimes`, `GlobalMemoryStatusEx`, `GetDiskFreeSpaceExW`).
- **Remote Windows Servers**: Enable `SNMP-Service`, set Read-Only community `public`, allow your TantraNMS server IP, and allow inbound UDP `161`.
- **Remote Linux Servers**: Install `net-snmp` / `snmpd`, configure `rocommunity public <YOUR_SUBNET>`, allow UDP `161`, and restart `snmpd`.
- **Switches / Firewalls**: Enable SNMP v2c read-only agent permitting the TantraNMS server IP.

---

## 🚀 Building & Running From Source

### 1. Prerequisites
- **Go**: 1.27+
- **Node.js**: 20.19+ or 22.12+ (with npm)
- **PostgreSQL**: 16+ or 18 on port `5432`

### 2. Database Configuration
TantraNMS auto-creates the `tantranms` database and tables on startup, or you can create it manually:
```sql
CREATE DATABASE tantranms;
```
Set your connection string and secret in `config.env` (or `backend/.env`):
```env
PORT=8081
DATABASE_URL=postgres://postgres:<YOUR_PASSWORD>@127.0.0.1:5432/tantranms?sslmode=disable
JWT_SECRET=<LONG_RANDOM_SECRET>
```

### 3. Development Mode
- **Backend:**
  ```powershell
  cd backend
  go run ./cmd/server
  ```
  Runs API on `http://127.0.0.1:8081`.
- **Frontend:**
  ```powershell
  cd frontend
  npm install
  npm run dev
  ```
  Runs Vite dev server on `http://localhost:5173`.
- Or use the launcher scripts: `.\run.ps1` / `run.bat` (and `stop.bat` to stop).

### 4. Production Build & Windows Service Deployment
```powershell
# 1. Build Frontend
npm --prefix frontend run build

# 2. Copy compiled assets into Go embed directory
Copy-Item -Path 'frontend\dist\*' -Destination 'backend\internal\web\dist' -Recurse -Force -Exclude 'ProjectDocument'

# 3. Build Go Server Binary
cd backend
go build -ldflags="-s -w" -o tantranms-server.exe ./cmd/server

# 4. Deploy to Windows Service (TantraNMSService)
Stop-Service TantraNMSService -ErrorAction SilentlyContinue
Copy-Item tantranms-server.exe 'C:\Program Files\TantraNMS\tantranms-server.exe' -Force
Start-Service TantraNMSService
```

---

## 🔐 Default Credentials

| Username | Password | Role |
| :--- | :--- | :--- |
| `admin` | `admin123` | **SuperAdmin** |
| `operator` | `operator123` | **Operator** |

> **Security Reminder:** Change all default passwords and set a strong `JWT_SECRET` in `config.env` immediately after first login.

---

## 🤝 Contributing

Contributions from network engineers, developers, and community users are warmly welcome!
- Read **[CONTRIBUTING.md](CONTRIBUTING.md)** to get started.
- Report bugs or suggest features via [GitHub Issues](https://github.com/Deepakksah/TantraNMS/issues).
- Submit Pull Requests for features, fixes, vendor MIBs, or documentation.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
