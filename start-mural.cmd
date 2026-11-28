@echo off
setlocal
title MURAL - Multi-display wallpaper studio
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js 18+ is required to run MURAL.
  echo  Download it from https://nodejs.org/
  echo.
  pause
  exit /b 1
)

echo.
echo  Starting MURAL...
echo  The browser will open automatically. Close this window to stop.
echo.
node server.js --open
if errorlevel 1 pause
