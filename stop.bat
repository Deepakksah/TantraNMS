@echo off
title Stop TantraNMS Services
echo =====================================================================
echo                STOPPING TantraNMS APPLICATION SERVICES
echo =====================================================================
echo.
taskkill /F /IM tantranms-server.exe 2>nul
taskkill /F /IM vnms-server.exe 2>nul
taskkill /F /FI "WINDOWTITLE eq TantraNMS Backend*" 2>nul
taskkill /F /FI "WINDOWTITLE eq TantraNMS Frontend*" 2>nul
echo [OK] All TantraNMS backend and frontend server windows closed.
echo.
pause

