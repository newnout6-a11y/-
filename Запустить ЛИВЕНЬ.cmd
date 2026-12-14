@echo off
chcp 65001 >nul
setlocal EnableExtensions
title ЛИВЕНЬ 2.0 — Северный порт

set "ROOT=%~dp0"
set "NODE_BIN="
if exist "%ROOT%runtime\node.exe" set "NODE_BIN=%ROOT%runtime\node.exe"
if not defined NODE_BIN if exist "%ROOT%output\v2\finish\node.exe" set "NODE_BIN=%ROOT%output\v2\finish\node.exe"
if not defined NODE_BIN (
  for /f "delims=" %%I in ('where node.exe 2^>nul') do if not defined NODE_BIN set "NODE_BIN=%%I"
)
if not defined NODE_BIN (
  echo Не найден Node.js. Установите Node.js 22+ или положите node.exe в папку runtime.
  pause
  exit /b 1
)

set "SERVER_JS="
if exist "%ROOT%dist\server\main.mjs" set "SERVER_JS=%ROOT%dist\server\main.mjs"
if not defined SERVER_JS if exist "%ROOT%app\server\main.mjs" set "SERVER_JS=%ROOT%app\server\main.mjs"
if not defined SERVER_JS if exist "%ROOT%server\main.mjs" set "SERVER_JS=%ROOT%server\main.mjs"
if not defined SERVER_JS (
  echo Не найдена сборка игры ^(dist\server\main.mjs^). Выполните: npm run build
  pause
  exit /b 1
)

"%NODE_BIN%" "%SERVER_JS%" --open %*
if errorlevel 1 (
  echo.
  echo Сервер завершился с ошибкой.
  pause
  exit /b 1
)
