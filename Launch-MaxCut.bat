@echo off
title MaxCut Business Edition 2.9.6.8
cd /d "%~dp0"

:: Launch standalone offline WebView2 MaxCut Business Edition desktop executable
if exist "desktop-bin\MaxCut.exe" (
    start "" "desktop-bin\MaxCut.exe" %*
    exit /b 0
)

echo Standalone MaxCut.exe not found. Building now...
powershell -ExecutionPolicy Bypass -File "%~dp0build-desktop.ps1"
if exist "desktop-bin\MaxCut.exe" (
    start "" "desktop-bin\MaxCut.exe" %*
    exit /b 0
)
pause
