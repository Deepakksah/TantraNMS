@echo off
setlocal enabledelayedexpansion
title TantraNMS GitHub Push and Release Automation

echo ================================================================================
echo   TantraNMS ENTERPRISE NOC — GITHUB RELEASE DEPLOYER (v2.1.0)
echo ================================================================================
echo.
cd /d "%~dp0.."

echo [*] Checking GitHub Authentication status...
gh auth status >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [!] GitHub account not logged in.
    echo [*] Opening browser for GitHub authorization...
    echo.
    gh auth login -p https -w
    if %ERRORLEVEL% NEQ 0 (
        echo [ERROR] Authentication failed or was cancelled.
        pause
        exit /b 1
    )
)

echo.
echo [*] Publishing GitHub Release v2.1.0 and uploading setup assets...
echo     1. TantraNMS-Enterprise-Setup-v2.1.0.exe (All-in-One Offline Installer)
echo     2. TantraNMS-v2.1.0.msi (Core MSI Package)
echo     3. TantraNMS-v2.1.0-windows-x64-portable.zip (Portable Windows Server)
echo     4. TantraNMS_ERROR_AND_SOLUTION_GUIDE.pdf (Troubleshooting Manual)
echo     5. HOW_TO_INSTALL.txt (Installation Guide)
echo     6. SHA256SUMS.txt (Integrity Checksums)
echo.

gh release create v2.1.0 "release\TantraNMS-v2.1.0\TantraNMS-Enterprise-Setup-v2.1.0.exe" "release\TantraNMS-v2.1.0\TantraNMS-v2.1.0.msi" "release\TantraNMS-v2.1.0\TantraNMS-v2.1.0-windows-x64-portable.zip" "release\TantraNMS-v2.1.0\TantraNMS_ERROR_AND_SOLUTION_GUIDE.pdf" "release\TantraNMS-v2.1.0\HOW_TO_INSTALL.txt" "release\TantraNMS-v2.1.0\SHA256SUMS.txt" --title "TantraNMS v2.1.0" --notes-file "release\TantraNMS-v2.1.0\RELEASE_NOTES.md"

if %ERRORLEVEL% NEQ 0 (
    echo [*] If release v2.1.0 already exists, uploading/overwriting assets...
    gh release upload v2.1.0 "release\TantraNMS-v2.1.0\TantraNMS-Enterprise-Setup-v2.1.0.exe" "release\TantraNMS-v2.1.0\TantraNMS-v2.1.0.msi" "release\TantraNMS-v2.1.0\TantraNMS-v2.1.0-windows-x64-portable.zip" "release\TantraNMS-v2.1.0\TantraNMS_ERROR_AND_SOLUTION_GUIDE.pdf" "release\TantraNMS-v2.1.0\HOW_TO_INSTALL.txt" "release\TantraNMS-v2.1.0\SHA256SUMS.txt" --clobber
)

echo.
echo ================================================================================
echo   SUCCESS! TantraNMS v2.1.0 is live in GitHub Releases:
echo   https://github.com/Deepakksah/TantraNMS/releases
echo ================================================================================
echo.
pause
