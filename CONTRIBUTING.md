# Contributing to TantraNMS

Thank you for your interest in improving **TantraNMS**! Anyone is welcome to use TantraNMS on their own network (home lab, office, campus, datacenter, or ISP) and contribute improvements back to the community.

---

## Architecture Overview

- **Backend (`backend/`, Go module `tantranms`):** Go 1.27 (`net/http` + Gin), PostgreSQL 16/18 (`pgx/v5`, database `tantranms`), ICMP/SNMP/HTTP/HTTPS/SSL/DNS poller (`internal/poller/`), passive Syslog (UDP 514) & SNMP Trap (UDP 162) listeners, subnet discovery (`internal/scanner/`), and Windows Service (`TantraNMSService`).
- **Frontend (`frontend/`):** React 19 + TypeScript 7 + Vite 8 + Recharts + jsPDF/html2canvas, including:
  - PRTG-style real-time multi-sensor charts (`src/components/PrtgGroupChartsPanel.tsx`)
  - 3D Switch Port Faceplate (`src/components/SwitchFaceplate3D.tsx`)
  - Full Light & Dark theme support (`src/index.css`)

---

## Local Development Setup

### Prerequisites
- **Go** 1.27+
- **Node.js** 20.19+ or 22.12+ & npm
- **PostgreSQL** 16+ or 18 (auto-initializes `tantranms` database and schema on startup)

### 1. Run the Backend
```powershell
cd backend
# Optional: set DATABASE_URL="postgres://postgres:root@127.0.0.1:5432/tantranms?sslmode=disable"
# Optional: set JWT_SECRET="your-random-secret"
go run ./cmd/server
```
The API server starts on `http://127.0.0.1:8081`.

### 2. Run the Frontend (Dev Mode)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser (API calls proxy to `:8081`).

### 3. Production Build
```powershell
npm --prefix frontend run build
Copy-Item -Path 'frontend\dist\*' -Destination 'backend\internal\web\dist' -Recurse -Force -Exclude 'ProjectDocument'
cd backend
go build -ldflags="-s -w" -o tantranms-server.exe ./cmd/server
```

---

## How to Contribute

1. **Fork** this repository on GitHub.
2. **Create a feature branch:**
   ```bash
   git checkout -b feat/your-feature-name
   ```
3. **Verify before committing:**
   - Frontend type-check & build: `npm --prefix frontend run build`
   - Backend build: `cd backend && go build ./...`
4. **Commit & push** your changes with a clear commit message.
5. **Open a Pull Request** describing what you improved and how to test it.

---

## Ideas for Contributors
- Cross-platform Linux systemd service support (`service_linux.go`)
- NetFlow / sFlow (UDP 2055) protocol breakdown enhancements
- Agentless Windows WMI/WinRM & Linux SSH service monitoring
- Custom per-device threshold alert rules UI
- Additional vendor MIBs (Cisco, Juniper, Aruba, MikroTik, Ubiquiti)
