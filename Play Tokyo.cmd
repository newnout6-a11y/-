@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
set "TOKYO_DIR="
set "TOKYO_PORT="
title TOUGE
if not exist "output\reboot\yandex\assets\Player.wasm" (
  call npm run build:tokyo
  if errorlevel 1 goto failed
)
node tools\tokyo\serve.mjs --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo Build or launch failed. Install Node.js 22.13 or newer, run npm ci, then npm run build:tokyo.
pause
exit /b 1
