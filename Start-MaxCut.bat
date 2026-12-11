@echo off
title Launch MaxCut Business Edition
echo Starting MaxCut Business Edition...

:: Try launching in Microsoft Edge app mode (frameless desktop window)
start msedge.exe --app=http://localhost:5173/ 2>nul
if %ERRORLEVEL% EQU 0 exit /b

:: Fallback to Chrome app mode
start chrome.exe --app=http://localhost:5173/ 2>nul
if %ERRORLEVEL% EQU 0 exit /b

:: Fallback to default browser
start http://localhost:5173/
exit /b
