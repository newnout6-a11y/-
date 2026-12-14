@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title KERBLINE - Host LAN
set "NODE_OPTIONS="
set "NODE_PATH="
set "LIVEN_ROOT="
set "LIVEN_PORT="
set "LIVEN_ORIGINS="
set "LIVEN_OPEN=1"
set "LIVEN_HOST=0.0.0.0"
set "GAME=%~dp0app\server\main.mjs"
if not exist "%GAME%" set "GAME=%~dp0dist\server\main.mjs"
if not exist "%GAME%" (
  echo KERBLINE could not find its game files.
  echo Extract the complete game ZIP first. From source, run npm ci and npm run build.
  goto :failed
)
set "ENGINE=%~dp0runtime\node.exe"
if not exist "%ENGINE%" (
  where node.exe >nul 2>&1
  if errorlevel 1 (
    echo No runtime found. Extract the full Windows x64 game ZIP or install Node.js 22.13 or newer.
    goto :failed
  )
  set "ENGINE=node.exe"
)
"%ENGINE%" -e "const v=process.versions.node.split('.').map(Number);process.exit(v[0]>22||(v[0]===22&&v[1]>=13)?0:1)"
if errorlevel 1 (
  echo KERBLINE requires Node.js 22.13 or newer. Use the included Windows x64 runtime if available.
  goto :failed
)
echo KERBLINE / Host LAN
echo Leave this window open while playing. To stop, press Ctrl+C.
"%ENGINE%" "%GAME%" --lan --open
if errorlevel 1 goto :failed
exit /b 0

:failed
echo.
echo The game did not start. See START HERE.txt for instructions.
pause
exit /b 1
