# TantraNMS — Features, UI Pages & API Guide

A complete map of **where every feature appears in the UI**, **which API endpoint powers it**, and **how to use it**.

---

## 1. Where Every Feature Lives (UI + API Map)

| # | Feature | Where It Appears (UI Page) | Backend API / Mechanism | Status |
|---|---|---|---|---|
| 1 | **Real 1H–1Y Historical Charts** | **Dashboard / Device Charts (`PrtgGroupChartsPanel`)**, **Device Chart Modal**, **Reports (`ReportsView`)** | `GET /api/v1/devices/:id/metrics?type=...&range=1h\|6h\|24h\|7d\|1m\|3m\|6m\|1y` & `GET /api/v1/metrics/trend?range=daily\|weekly\|monthly\|yearly` (PostgreSQL `device_metrics_hourly` & `device_metrics_daily`) | **UI + API Live** |
| 2 | **Real Server / Machine Uptime** | **Devices** (`UPTIME` column), **Device Chart Modal** header, **Dashboard → Leaderboard → Shortest Uptime**, **Tree View** | Windows `GetTickCount64` + SNMP `hrSystemUptime` (`devices.uptime_seconds`) | **UI + API Live** |
| 3 | **Public Status Page** | Open **`/status`** directly in browser (no login required) | `GET /api/v1/public/status` | **UI + API Live** |
| 4 | **Prometheus / Grafana Exporter** | Scrape externally from Prometheus/Grafana (no UI page needed) | `GET /metrics` (`text/plain; version=0.0.4`) | **API Live** |
| 5 | **Auto Reboot Detection Alert** | **Alerts** page (`DeviceRebooted` warning alert) + Webhooks | Poller checks `newUptime < prevUptime` (`poller/worker.go` → `alerts/engine.go`) | **Background + Alerts UI** |
| 6 | **SSL/TLS Expiry Alert** | **Alerts** page (`SSLExpiring` warning ≤30d / critical ≤7d) + Webhooks | Poller probe (`poller/probes.go` → `alerts.EvaluateSSLExpiry`) | **Background + Alerts UI** |
| 7 | **64-bit `IF-MIB` Per-Port Bandwidth** | **Ports** view & **Traffic** charts (`net_traffic`) | `poller/ports.go` computes real `(Δoctets × 8) / Δt` bps rates | **Background + Charts** |
| 8 | **Scheduled New/Rogue Device Alert** | Logs + configured Webhooks (`NewDeviceDetected`) | `poller/rogue_watcher.go` scans local `/24` every 15 min | **Background + Webhooks** |
| 9 | **Telegram / Discord / Slack Webhooks** | **Settings → Cloud, DevOps & Automation** (`Save` + `Test` buttons) | `GET/POST /api/v1/settings/webhooks`, `POST /api/v1/notifications/webhook/test` | **UI + API Live** |
| 10 | **Custom Per-Device Alert Rules** | **Settings → Cloud, DevOps & Automation** (Rule builder + Delete) | `GET/POST /api/v1/alert-rules`, `DELETE /api/v1/alert-rules/:id` | **UI + API Live** |
| 11 | **Agentless SSH / WinRM / RDP Probe** | **Device Chart Modal → `SSH/WinRM` button** (live badge strip) | `POST /api/v1/devices/:id/agentless-check` (TCP 22 banner, 5985/5986, 3389) | **UI + API Live** |
| 12 | **Network Config Backup & Diff** | **Settings → Cloud, DevOps & Automation** (Save + green/red diff viewer) | `GET/POST /api/v1/configs/backups`, `GET /api/v1/configs/diff?from=1&to=2` | **UI + API Live** |
| 13 | **Live Version Update Checker** | **Settings → Cloud, DevOps & Automation** quick link | `GET /api/v1/system/version` (cached 6h GitHub Releases check) | **UI + API Live** |
| 14 | **OpenAPI 3.0 Spec** | **Settings → Cloud, DevOps & Automation** quick link | `GET /api/v1/openapi.json` (Postman / Swagger / Insomnia ready) | **API Live** |
| 15 | **K8s Probes & Manifests** | Deploy with `kubectl apply -f k8s/tantranms.yaml` | `GET /livez` & `GET /readyz` (real PostgreSQL ping) | **Ready** |
| 16 | **Scoped API Keys (`tnms_...`)** | **Settings → Cloud, DevOps & Automation** (Create once + Copy + Revoke) | `GET/POST/DELETE /api/v1/api-keys` (SHA-256 hashed) | **UI + API Live** |
| 17 | **External REST API / HTTP Monitors** | **Settings → Cloud, DevOps & Automation** (`Add`, `Check Now`, `Delete`) | `GET/POST/DELETE /api/v1/http-monitors`, `POST /api/v1/http-monitors/:id/check` | **UI + API Live** |
| 18 | **Grafana Dashboard JSON** | Import `docs/grafana-tantranms-dashboard.json` into Grafana | Scrapes live `GET /metrics` | **Ready** |
| 19 | **Docker & Linux Support** | Deploy anywhere via Docker or Linux binary | `Dockerfile`, `docker-compose.yml`, `service_unix.go`, `ping_unix.go`, `host_metrics_unix.go` | **Ready** |
| 20 | **Go Unit Tests + CI Gate** | GitHub Actions tab on every PR | `go test ./internal/alerts/... ./internal/api/...` in `.github/workflows/ci.yml` | **Active** |

---

## 2. Quick API Test Examples (cURL / PowerShell)

### Prometheus Scrape Config (`prometheus.yml`)
```yaml
scrape_configs:
  - job_name: tantranms
    metrics_path: /metrics
    static_configs:
      - targets: ["192.0.2.10:8081"]
```

### Configure Discord / Slack / Telegram Webhook
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:8081/api/v1/settings/webhooks" `
  -ContentType "application/json" `
  -Body '{
    "enabled": true,
    "discord_url": "https://discord.com/api/webhooks/YOUR_ID/YOUR_TOKEN",
    "slack_url": "",
    "telegram_bot_token": "",
    "telegram_chat_id": "",
    "generic_webhook_url": ""
  }'
```

### Test a Webhook
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:8081/api/v1/notifications/webhook/test" `
  -ContentType "application/json" `
  -Body '{
    "provider": "discord",
    "webhook_url": "https://discord.com/api/webhooks/YOUR_ID/YOUR_TOKEN",
    "message": "Hello from TantraNMS!"
  }'
```

### Run Agentless SSH / WinRM / RDP Check
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:8081/api/v1/devices/1/agentless-check"
```

### Save & Diff Network Device Configs
```powershell
# Save v1 & v2
Invoke-RestMethod -Method Post -Uri "http://localhost:8081/api/v1/configs/backups" `
  -ContentType "application/json" `
  -Body '{"device_id":1,"label":"before-change","content":"hostname sw-01\nvlan 10"}'

Invoke-RestMethod -Method Post -Uri "http://localhost:8081/api/v1/configs/backups" `
  -ContentType "application/json" `
  -Body '{"device_id":1,"label":"after-change","content":"hostname sw-01\nvlan 20"}'

# Diff v1 vs v2
Invoke-RestMethod -Uri "http://localhost:8081/api/v1/configs/diff?from=1&to=2"
```

### Create a Custom Alert Rule
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:8081/api/v1/alert-rules" `
  -ContentType "application/json" `
  -Body '{"name":"High CPU","device_id":null,"metric":"cpu","operator":">","threshold":85,"severity":"warning","enabled":true}'
```

---

## 3. Running With Docker Compose

```bash
export POSTGRES_PASSWORD="strong-password-here"
export JWT_SECRET="a-very-long-random-secret"
docker compose up -d --build
```
Open:
- **Dashboard:** `http://localhost:8081`
- **Public Status Page:** `http://localhost:8081/status`
- **Prometheus Metrics:** `http://localhost:8081/metrics`

