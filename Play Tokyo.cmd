@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0"
set "TOKYO_DIR="
set "TOKYO_PORT="
title TOUGE
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 22.13 or newer is required to run this local preview.
  pause
  exit /b 1
)
if not exist "output\reboot\yandex\index.html" goto build
if not exist "output\reboot\yandex\assets\Player.wasm" (
  goto build
)
goto play
:build
call npm run build:tokyo
if errorlevel 1 goto failed
:play
node tools\tokyo\serve.mjs --open
if errorlevel 1 goto failed
exit /b 0
:failed
echo TOUGE could not start. See the error above.
pause
exit /b 1
