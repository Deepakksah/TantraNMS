@echo off
setlocal enabledelayedexpansion
title TantraNMS GitHub Push and Release Automation

echo ================================================================================
echo   VERACITY NETWORK MANAGEMENT SYSTEM (TantraNMS) — GITHUB RELEASE DEPLOYER
echo ================================================================================
echo.
cd /d "E:\SahProject\TantraNMS"

echo [*] Checking GitHub Authentication status...
gh auth status >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [!] GitHub account not logged in.
    echo [*] Opening browser for 1-click GitHub authorization...
    echo.
    gh auth login -p https -w
    if %ERRORLEVEL% NEQ 0 (
        echo [ERROR] Authentication failed or was cancelled.
        pause
        exit /b 1
    )
)

echo.
echo [*] Configuring Git credentials for GitHub...
gh auth setup-git

echo.
echo [*] Pushing latest 16 enterprise commits to https://github.com/Deepakksah/TantraNMS.git...
git push origin main
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Git push failed. Please verify repository write permissions.
    pause
    exit /b 1
)
echo [OK] Code successfully pushed to main branch!

echo.
echo [*] Publishing GitHub Release v2.0.0 and uploading setup assets...
echo     1. TantraNMS-Enterprise-Setup.exe (515 MB All-in-One Bundle)
echo     2. TantraNMS-Enterprise-Setup.rar (447 MB Compressed Setup)
echo     3. TantraNMS.msi (8.18 MB Core MSI Package)
echo     4. TantraNMS_ERROR_AND_SOLUTION_GUIDE.pdf (Enterprise Manual)
echo.

gh release create v2.0.0 "production\TantraNMS-Enterprise-Setup.exe" "production\TantraNMS-Enterprise-Setup.rar" "production\TantraNMS.msi" "production\TantraNMS_ERROR_AND_SOLUTION_GUIDE.pdf" --title "TantraNMS v2.0.0" --notes-file "production\HOW_TO_INSTALL.txt"

if %ERRORLEVEL% NEQ 0 (
    echo [*] If release v2.0.0 already exists, uploading/overwriting assets...
    gh release upload v2.0.0 "production\TantraNMS-Enterprise-Setup.exe" "production\TantraNMS-Enterprise-Setup.rar" "production\TantraNMS.msi" "production\TantraNMS_ERROR_AND_SOLUTION_GUIDE.pdf" --clobber
)

echo.
echo ================================================================================
echo   SUCCESS! TantraNMS v2.0.0 is live in GitHub Releases:
echo   https://github.com/Deepakksah/TantraNMS/releases
echo ================================================================================
echo.
pause
