# Contributing to Tantra NMS (Tantra Network Management System)

Thank you for your interest in improving **Tantra NMS**! Contributions from developers, network engineers, and UI/UX designers are warmly welcome.

---

## Architecture Overview

- **Backend (`backend/`):** Go (`net/http` + Gin), PostgreSQL (`pgx/v5`), high-concurrency ICMP/SNMP/HTTP/HTTPS/SSL/DNS poller (`internal/poller/`), passive Syslog (UDP 514) & SNMP Trap (UDP 162) listeners, and subnet discovery (`internal/scanner/`).
- **Frontend (`frontend/`):** React + TypeScript + Vite + Recharts + jsPDF/html2canvas, including:
  - PRTG-style real-time multi-sensor charts (`src/components/PrtgGroupChartsPanel.tsx`)
  - 3D Switch Port Faceplate (`src/components/SwitchFaceplate3D.tsx`)
  - Full Light & Dark theme support (`src/index.css`)

---

## Local Development Setup

### Prerequisites
- **Go** 1.22+
- **Node.js** 20+ & npm
- **PostgreSQL** 16+ (auto-initializes `vnms` database and schema on startup)

### 1. Run the Backend
```bash
cd backend
# Optional: set DATABASE_URL="postgres://postgres:root@127.0.0.1:5432/vnms?sslmode=disable"
go run ./cmd/server
```
The API server starts on `http://127.0.0.1:8081`.

### 2. Run the Frontend (Dev Mode)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser (API calls automatically proxy to `:8081`).

### 3. Production Build
```bash
cd frontend
npm run build
# Copy dist/ into backend/internal/web/dist/ so Go embeds the latest UI
```
```bash
cd backend
go build -o vnms-server ./cmd/server
```

---

## How to Contribute

1. **Fork** this repository on GitHub.
2. **Create a feature branch:**
   ```bash
   git checkout -b feat/your-feature-name
   ```
3. **Verify before committing:**
   - Frontend type-check & build: `cd frontend && npm run build`
   - Backend build: `cd backend && go build ./...`
4. **Commit & push** your changes with a clear commit message.
5. **Open a Pull Request** describing what you improved and how to test it.

---

## Ideas for Contributors
- NetFlow / sFlow (UDP 2055) traffic protocol breakdown
- Agentless Windows WMI/WinRM & Linux SSH service monitoring
- Custom per-device threshold alert rules UI
- Additional vendor MIBs (Cisco, Juniper, Aruba, MikroTik, Ubiquiti)

