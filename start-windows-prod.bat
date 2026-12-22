@echo off
title ALL ONE - Production Build (Windows)
echo ======================================================
echo   ALL ONE - Local Production Server
echo ======================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
  echo [ERROR] Node.js is not installed.
  echo Please install Node.js LTS from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [SETUP] Installing dependencies...
  call npm install
  if %ERRORLEVEL% neq 0 (
    pause
    exit /b 1
  )
)

echo [BUILD] Building frontend and Node.js backend...
call npm run build
if %ERRORLEVEL% neq 0 (
  echo [ERROR] Build failed.
  pause
  exit /b 1
)

set NODE_ENV=production
echo [START] Running production server on http://localhost:3000
call npm start
pause
