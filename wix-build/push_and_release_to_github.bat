@echo off
setlocal enabledelayedexpansion
title TantraNMS v2.2.0 GitHub Release Publisher

echo ================================================================================
echo   TantraNMS ENTERPRISE NOC v2.2.0 — GITHUB RELEASE DEPLOYER
echo ================================================================================
echo.
cd /d "%~dp0.."

echo [*] Clearing any stale GH_TOKEN env variable...
set GH_TOKEN=
set GITHUB_TOKEN=

echo [*] Checking GitHub Authentication status...
gh auth status >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [!] GitHub CLI not logged in. Opening browser for OAuth login...
    gh auth login -p https -w
    if %ERRORLEVEL% NEQ 0 (
        echo [ERROR] Authentication failed or was cancelled.
        pause
        exit /b 1
    )
)

gh auth setup-git

echo.
echo [*] Pushing latest commits to https://github.com/Deepakksah/TantraNMS.git ...
git push origin main
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Git push failed.
    pause
    exit /b 1
)
echo [OK] Code pushed to main!

echo.
echo [*] Publishing GitHub Release v2.2.0 with all assets...
gh release create v2.2.0 ^
  "release\TantraNMS-v2.2.0\TantraNMS-Enterprise-Setup-v2.2.0.exe" ^
  "release\TantraNMS-v2.2.0\TantraNMS-v2.2.0.msi" ^
  "release\TantraNMS-v2.2.0\TantraNMS-v2.2.0-windows-x64-portable.zip" ^
  "release\TantraNMS-v2.2.0\TantraNMS-v2.2.0-linux-x64.tar.gz" ^
  "release\TantraNMS-v2.2.0\TantraNMS_ERROR_AND_SOLUTION_GUIDE.pdf" ^
  "release\TantraNMS-v2.2.0\HOW_TO_INSTALL.txt" ^
  "release\TantraNMS-v2.2.0\SHA256SUMS.txt" ^
  --title "TantraNMS v2.2.0" ^
  --notes-file "release\TantraNMS-v2.2.0\RELEASE_NOTES.md" ^
  --latest

if %ERRORLEVEL% NEQ 0 (
    echo [*] Release v2.2.0 already exists — uploading/overwriting assets...
    gh release upload v2.2.0 ^
      "release\TantraNMS-v2.2.0\TantraNMS-Enterprise-Setup-v2.2.0.exe" ^
      "release\TantraNMS-v2.2.0\TantraNMS-v2.2.0.msi" ^
      "release\TantraNMS-v2.2.0\TantraNMS-v2.2.0-windows-x64-portable.zip" ^
      "release\TantraNMS-v2.2.0\TantraNMS-v2.2.0-linux-x64.tar.gz" ^
      "release\TantraNMS-v2.2.0\TantraNMS_ERROR_AND_SOLUTION_GUIDE.pdf" ^
      "release\TantraNMS-v2.2.0\HOW_TO_INSTALL.txt" ^
      "release\TantraNMS-v2.2.0\SHA256SUMS.txt" ^
      --clobber
)

echo.
echo ================================================================================
echo   SUCCESS! TantraNMS v2.2.0 is live:
echo   https://github.com/Deepakksah/TantraNMS/releases/tag/v2.2.0
echo ================================================================================
echo.
pause
