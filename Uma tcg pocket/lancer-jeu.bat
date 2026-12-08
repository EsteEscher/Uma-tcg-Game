@echo off
title Uma Musume TCG Pocket - Serveur Local
cd /d "%~dp0"

echo ==================================================
echo   Uma Musume TCG Pocket - Demarrage du serveur
echo ==================================================
echo.

where python >nul 2>nul
if %errorlevel%==0 (
  echo Serveur Python lance sur http://localhost:8080
  start "" "http://localhost:8080"
  python -m http.server 8080
  goto :eof
)

where npx >nul 2>nul
if %errorlevel%==0 (
  echo Serveur Node lance sur http://localhost:8080
  start "" "http://localhost:8080"
  npx --yes serve -l 8080 .
  goto :eof
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
