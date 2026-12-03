@echo off
chcp 65001 >nul
title POS server - do not close
cd /d "%~dp0"
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 LTS from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
node --disable-warning=ExperimentalWarning server.mjs
echo.
echo POS server stopped.
pause
