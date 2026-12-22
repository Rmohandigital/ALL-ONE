@echo off
title ALL ONE - Zero-Cost Local Server (Windows)
echo ======================================================
echo   ALL ONE - Academic Learning Platform (Local Mode)
echo ======================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
  echo [ERROR] Node.js is not installed.
  echo Please install Node.js LTS from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)

if not exist ".env" (
  echo [SETUP] Creating .env from .env.example ...
  copy ".env.example" ".env" >nul
  echo.
  echo [ACTION] Open .env in Notepad and add your free GROQ_API_KEY
  echo          (from https://console.groq.com/keys) if you want cloud AI replies.
  echo          You can also enable local Ollama by setting ENABLE_OLLAMA=true.
  echo.
)

if not exist "node_modules" (
  echo [SETUP] Installing dependencies (first time only)...
  call npm install
  if %ERRORLEVEL% neq 0 (
    echo [ERROR] npm install failed. Check your internet connection and retry.
    pause
    exit /b 1
  )
)

echo [START] Starting ALL ONE on http://localhost:3000
echo         Owner Control Panel: http://localhost:3000/owner-admin
echo         Press Ctrl+C to stop the server.
echo.
call npm run dev
pause
