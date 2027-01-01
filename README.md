<div align="center">

# ⚡ TantraNMS

### Open-Source Enterprise Network Management & Telemetry System

**Single-binary Go engine · Embedded React 19 dashboard · PostgreSQL 18 rollups · Built for real NOCs, datacenters, ISPs & homelabs.**

<br />

[![GitHub Stars](https://img.shields.io/github/stars/Deepakksah/TantraNMS?style=for-the-badge&logo=github&color=0ea5e9)](https://github.com/Deepakksah/TantraNMS/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/Deepakksah/TantraNMS?style=for-the-badge&logo=github&color=6366f1)](https://github.com/Deepakksah/TantraNMS/network/members)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-10b981?style=for-the-badge)](CONTRIBUTING.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge)](LICENSE)

[![Go](https://img.shields.io/badge/Go-1.27+-00ADD8?style=flat-square&logo=go&logoColor=white)](https://go.dev)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-336791?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![CI](https://img.shields.io/github/actions/workflow/status/Deepakksah/TantraNMS/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/Deepakksah/TantraNMS/actions)

<br />

[**📥 Download v2.1.0**](https://github.com/Deepakksah/TantraNMS/releases) ·
[**✨ Features**](#-key-features) ·
[**📖 UI & API Guide**](docs/FEATURES_AND_API_GUIDE.md) ·
[**⚡ Quick Start**](#-quick-start) ·
[**🗺️ Roadmap**](#%EF%B8%8F-roadmap--good-first-issues) ·
[**🤝 Contribute**](#-contribute--grow-tantranms) ·
[**🔐 Security**](SECURITY.md)

</div>

---

## 🎯 Why TantraNMS?

Most network monitors are either **expensive & sensor-limited**, or **heavy PHP/Java stacks** that take hours to configure. **TantraNMS** gives you a fast, modern, self-hosted NOC dashboard that installs in minutes and runs completely on **your own network** with **zero subscription fees**.

| Capability | TantraNMS | Typical Legacy NMS |
|---|:---:|:---:|
| **Cost & License** | Free & Open-Source (**MIT**) | Paid per-sensor licenses |
| **Deployment** | **1 binary** (embedded React UI) or Offline Setup `.exe` | Multi-service PHP/Java/Apache stacks |
| **Real Time-Series History** | **1H → 1Y** charts with automatic **hourly & daily PostgreSQL rollups** (2-year retention) | Slow full-table scans or limited free history |
| **Real OS Uptime** | Windows Kernel (`GetTickCount64`) + SNMP `hrSystemUptime` | Often SNMP-daemon-only uptime |
| **Live Dashboards** | 3D Switch Faceplate, PRTG-style multi-sensor graphs, NOC Wallboard | Static tables |
| **Data Ownership** | 100% local in **your** PostgreSQL database | Cloud vendor lock-in |

---

## ✨ Key Features

- **📡 High-Performance Go Telemetry Engine**
  - Concurrent ICMP fast-ping, SNMP v2c/v3 polling, HTTP/HTTPS/SSL/DNS checks, and embedded IEEE MAC OUI vendor detection.
  - Passive **Syslog (UDP 514)** and **SNMP Trap (UDP 162)** listeners.
- **📈 Real Daily, Weekly, Monthly & Yearly Charts**
  - Powered by PostgreSQL `device_metrics`, **`device_metrics_hourly`** (365-day retention), and **`device_metrics_daily`** (730-day / 2-year retention).
  - Timeframes: **`1H`** (raw), **`6H`** (5m avg), **`24H`** (15m avg), **`7D`** & **`1M`** (1h avg), **`3M` / `6M` / `1Y`** (1d avg) — loads in milliseconds!
  - Fleet-wide real historical trends on **Reports** via `/api/v1/metrics/trend`.
- **⏱️ Real Server & Machine Uptime**
  - Live OS boot uptime directly in the **Devices** table, **Device Chart Modal**, and **Shortest Uptime** leaderboard (no dummy values when SNMP is off).
- **🖥️ Rich NOC Visualization**
  - Interactive **3D Switch Port Faceplate**, **PRTG-style multi-sensor stacked graphs**, **LLDP Topology Map**, **42U Rack Wallboard**, Dark/Light theme, and **1-click PDF / CSV / JSON exports**.
- **🚨 Flapping Protection & Smart Alerting**
  - Hysteresis & parent-child dependency suppression, timed multi-stage escalations, SMTP/SMS gateways, and Teams/Slack webhooks.
- **🔐 Secure & Self-Hosted**
  - JWT authentication (`JWT_SECRET` configurable via `config.env`), bcrypt password hashing, and RBAC (`SuperAdmin` / `Operator`).

---

## ⚡ Quick Start

### Option 1: Windows Installer (Recommended — No Coding Needed)
Download from **[GitHub Releases](https://github.com/Deepakksah/TantraNMS/releases)**:

| File | Best For |
|---|---|
| `TantraNMS-Enterprise-Setup-v2.1.0.exe` | **All-in-One Offline Setup** (bundles PostgreSQL 18 + MSI + self-contained runtime) |
| `TantraNMS-v2.1.0.msi` | **Lightweight MSI** (if PostgreSQL 16/18 is already installed) |
| `TantraNMS-v2.1.0-windows-x64-portable.zip` | **Portable server** (extract & run `Start-TantraNMS.bat`) |
| `TantraNMS_ERROR_AND_SOLUTION_GUIDE.pdf` | Troubleshooting & error solution manual |
| `SHA256SUMS.txt` | Verify download integrity with `Get-FileHash` |

> **Default First Login:** Open `http://localhost:8081` → `admin` / `admin123` (SuperAdmin) or `operator` / `operator123` (Operator). **Change passwords & `JWT_SECRET` immediately after first login!**

### Option 2: Run From Source (Developers)
**Prerequisites:** Go `1.27+` · Node.js `20.19+` / `22.12+` · PostgreSQL `16+` or `18`

```powershell
# 1. Clone your fork
git clone https://github.com/<your-username>/TantraNMS.git
cd TantraNMS

# 2. Configure env (database 'tantranms' is auto-created on startup!)
#    PORT=8081
#    DATABASE_URL=postgres://postgres:<YOUR_PASSWORD>@127.0.0.1:5432/tantranms?sslmode=disable
#    JWT_SECRET=<LONG_RANDOM_SECRET>

# 3. Start backend (API + embedded UI on http://127.0.0.1:8081)
cd backend
go run ./cmd/server

# 4. (Optional) Start frontend dev server (http://localhost:5173)
cd ..\frontend
npm install
npm run dev
```

Or double-click **`run.ps1` / `run.bat`** on Windows (and **`stop.bat`** to stop).

### Production Build & Windows Service
```powershell
# 1. Build frontend & copy to Go embed folder
npm --prefix frontend run build
Remove-Item backend\internal\web\dist\assets\* -Force -ErrorAction SilentlyContinue
Copy-Item -Path 'frontend\dist\*' -Destination 'backend\internal\web\dist' -Recurse -Force

# 2. Build Go binary
cd backend
go build -ldflags="-s -w" -o tantranms-server.exe ./cmd/server

# 3. Deploy to Windows Service (TantraNMSService)
Stop-Service TantraNMSService -ErrorAction SilentlyContinue
Copy-Item tantranms-server.exe 'C:\Program Files\TantraNMS\tantranms-server.exe' -Force
Start-Service TantraNMSService
```

---

## 📖 Where Every Feature Lives (UI & API Map)

Full API examples, curl/PowerShell commands & Docker instructions: **[docs/FEATURES_AND_API_GUIDE.md](docs/FEATURES_AND_API_GUIDE.md)**

| Feature | Where To Find It | Endpoint / Status |
|---|---|---|
| **1H–1Y Real Charts** | Dashboard Charts, Device Modal, Reports | `GET /api/v1/devices/:id/metrics?range=...` · **UI + API** |
| **Real Server Uptime** | Devices `UPTIME` column, Modal header, Leaderboard | `devices.uptime_seconds` · **UI + API** |
| **Public Status Page** | Open **`/status`** (no login needed) | `GET /api/v1/public/status` · **UI + API** |
| **Prometheus Exporter** | Scrape with Prometheus / Grafana | `GET /metrics` · **API** |
| **Reboot & SSL Alerts** | **Alerts** page + Webhooks | Automatic background checks · **Live** |
| **Telegram / Discord / Slack** | **Settings → Cloud, DevOps & Automation** | `GET/POST /api/v1/settings/webhooks` · **UI + API** |
| **Custom Alert Rules** | **Settings → Cloud, DevOps & Automation** | `GET/POST/DELETE /api/v1/alert-rules` · **UI + API** |
| **Agentless SSH/WinRM/RDP** | **Device Modal → `SSH/WinRM` button** | `POST /api/v1/devices/:id/agentless-check` · **UI + API** |
| **Config Backup & Diff** | **Settings → Cloud, DevOps & Automation** | `GET/POST /api/v1/configs/backups`, `/diff` · **UI + API** |
| **External REST API Monitors** | **Settings → Cloud, DevOps & Automation** | `GET/POST/DELETE /api/v1/http-monitors` · **UI + API** |
| **Scoped API Keys (`tnms_...`)** | **Settings → Cloud, DevOps & Automation** | `GET/POST/DELETE /api/v1/api-keys` · **UI + API** |
| **OpenAPI 3.0 Spec** | Direct JSON import (Postman/Swagger) | `GET /api/v1/openapi.json` · **API** |
| **K8s Probes & Manifest** | `kubectl apply -f k8s/tantranms.yaml` | `GET /livez`, `GET /readyz` · **Ready** |
| **Grafana Dashboard** | Import `docs/grafana-tantranms-dashboard.json` | Scrapes `GET /metrics` · **Ready** |
| **Version Update Checker** | **Settings → Cloud, DevOps & Automation** | `GET /api/v1/system/version` · **UI + API** |

---

## 📡 Example Monitored Infrastructure *(Dummy Sample Data)*

> All hostnames and IPs below are **example/documentation values (`192.0.2.0/24`, RFC 5737)** — replace them with your own servers when deploying.

| Example Hostname | Example IP | Role / OS | Collection Method | Example Uptime |
|---|---|---|---|---|
| `nms-host-01` | `192.0.2.10` | Local TantraNMS Host (Windows) | Native Kernel APIs | `9d 10h` |
| `win-app-01` | `192.0.2.12` | Application Server (Windows Server) | SNMP v2c/v3 | `42d 6h` |
| `win-db-01` | `192.0.2.13` | Database Server (Windows Server) | SNMP v2c/v3 | `118d 3h` |
| `linux-web-01` | `192.0.2.18` | Web Node (Linux / `snmpd`) | SNMP v2c/v3 | `64d 19h` |
| `core-sw-01` | `192.0.2.2` | Core Managed Switch | SNMP v2c/v3 + Traps | `210d 11h` |
| `edge-fw-01` | `192.0.2.1` | Perimeter Gateway / Firewall | SNMP v2c/v3 + Syslog | `184d 2h` |

### Device Monitoring Prerequisites

See **[DEVICE_MONITORING_PREREQUISITES.md](DEVICE_MONITORING_PREREQUISITES.md)** for step-by-step setup commands:
- **Local Host:** Zero config (direct Windows Kernel APIs).
- **Remote Windows Servers:** Enable `SNMP-Service`, set Read-Only community `public`, allow your TantraNMS IP, open inbound **UDP `161`**.
- **Remote Linux Servers:** Install `net-snmp` / `snmpd`, set `rocommunity public <YOUR_SUBNET>`, allow **UDP `161`**, restart `snmpd`.
- **Switches / Firewalls:** Enable SNMP v2c read-only agent permitting the TantraNMS server IP.

---

## 🗺️ Roadmap & Good First Issues

Want to help make **TantraNMS** the best open-source NMS on GitHub? Pick any item below and open a PR!

- [x] **Cross-platform Linux `systemd` / signal support** (`backend/internal/service/service_unix.go`)
- [x] **Official `Dockerfile` & `docker-compose.yml`** (TantraNMS + PostgreSQL 18 one-command deploy)
- [x] **Discord / Telegram / Slack / Generic Webhook Alerts** (`/api/v1/settings/webhooks`, `/api/v1/notifications/webhook/test`)
- [x] **Prometheus `/metrics` exporter** for Grafana integration
- [x] **Auto Reboot Detection Alert** (fires warning when OS uptime drops)
- [x] **Public Status Page (`/status`)** (zero-login live status board)
- [ ] **Vendor MIB Packs** (Cisco, MikroTik, Aruba, Ubiquiti, Juniper, Fortinet)
- [ ] **Agentless WinRM / SSH** service & process checks
- [ ] **Automated tests** (Go unit tests + frontend Playwright smoke tests)
- [ ] **Localization / i18n** (Hindi, Spanish, German, Japanese, etc.)

---

## 🤝 Contribute & Grow TantraNMS

TantraNMS is **free to use on your own network** — homelab, office, school, datacenter, or ISP. *(Please only monitor networks and devices you own or are authorized to manage.)*

All changes to `main` are protected via **Fork → Branch → Pull Request → Automated CI (`Backend (Go)` + `Frontend (React + TS)`) → Maintainer Review**:

1. **Fork** this repository on GitHub.
2. **Create a branch:** `git checkout -b feat/your-awesome-feature`
3. **Verify locally:**
   - `npm --prefix frontend run build`
   - `cd backend && go build ./...`
4. **Open a Pull Request** using the built-in PR checklist — see **[CONTRIBUTING.md](CONTRIBUTING.md)**.
5. **Report bugs or request features** via [GitHub Issues](https://github.com/Deepakksah/TantraNMS/issues).

---

## 🏗️ Project Architecture

```text
TantraNMS/
├── backend/                  # Go 1.27 (module: tantranms)
│   ├── cmd/                  # server, proxy, setup_linux_snmp, diagnostic tools
│   ├── internal/
│   │   ├── api/              # 18 domain REST API controllers
│   │   ├── alerts/           # Hysteresis, flapping suppression, SMTP/SMS
│   │   ├── auth/             # JWT (reads JWT_SECRET) & bcrypt
│   │   ├── database/         # PostgreSQL 18 pool, tantranms DB, hourly/daily rollups
│   │   ├── models/           # Typed entities & telemetry structs
│   │   ├── ping/             # Raw ICMP fast-ping engine
│   │   ├── poller/           # SNMP, ports, syslog, trap, rollup & retention workers
│   │   ├── scanner/          # CIDR discovery & IEEE MAC OUI lookup
│   │   ├── service/          # Windows Service (TantraNMSService)
│   │   └── web/              # Embedded React SPA router & compiled dist/
│   ├── mibs/                 # Bundled standard MIBs
│   └── migrations/           # PostgreSQL DDL schema
├── frontend/                 # React 19 + TypeScript 7 + Vite 8
│   └── src/
│       ├── components/       # 3D Switch Faceplate, PRTG charts, modals, navbar, sidebar
│       ├── views/            # inventory, alerts, system, personnel, reports
│       ├── data/             # Feature registry & fallback profiles
│       ├── utils/            # Audio alerts, formatters, CSV/JSON/PDF exporters
│       └── types.ts          # Shared TypeScript interfaces
├── docs/                     # Setup & troubleshooting guides (MD, HTML, PDF)
├── wix-build/                # WiX v5 MSI & .NET 9 self-contained offline setup builder
└── .github/                  # CI workflow, CODEOWNERS, PR & Issue templates
```

---

## ⭐ Support the Project

If **TantraNMS** helped you monitor your network or saved you money on commercial NMS tools:

- Give it a **⭐ Star** on GitHub — it helps more network engineers discover the project!
- **Share it** with your IT/DevOps/homelab community.
- **Contribute** a fix, MIB, doc improvement, or idea via Pull Requests or Issues.

<div align="center">

[![Made with Go & React](https://img.shields.io/badge/Made%20with-Go%20%2B%20React%20%2B%20PostgreSQL-0ea5e9?style=flat-square)](https://github.com/Deepakksah/TantraNMS)

**Licensed under the [MIT License](LICENSE) · Built for the Open-Source Network Engineering Community.**

</div>
