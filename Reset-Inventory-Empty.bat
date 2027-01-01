@echo off
:: ============================================================================
:: TantraNMS Enterprise - 1-Click Inventory Reset & Data Cleaner
:: Clears all old/dummy devices and telemetry data from PostgreSQL database.
:: ============================================================================
echo.
echo ========================================================
echo   TantraNMS Enterprise - Inventory & Device Data Cleaner
echo ========================================================
echo.
echo [*] Sending Reset Request to TantraNMS Engine...

powershell -Command "try { $res = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8081/api/v1/devices/clear' -TimeoutSec 5; Write-Host '[SUCCESS]' $res.message -ForegroundColor Green } catch { Write-Host '[ERROR] Could not connect to TantraNMS service on port 8081. Ensure TantraNMSService is running.' -ForegroundColor Red }"

echo.
pause

