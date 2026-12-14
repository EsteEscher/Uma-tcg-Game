@echo off
title Uma Musume TCG Pocket - Serveur + Base SQLite
cd /d "%~dp0"

echo ==============================================================
echo   Uma Musume TCG Pocket - Serveur Web + Base SQLite (.NET 9)
echo ==============================================================
echo.

if exist "%~dp0server\bin\Release\net9.0\UmaTcgServer.exe" (
  echo Demarrage du serveur SQLite sur http://localhost:8080 ...
  start "" "http://localhost:8080"
  cd /d "%~dp0server"
  "%~dp0server\bin\Release\net9.0\UmaTcgServer.exe"
  goto :eof
)

where dotnet >nul 2>nul
if %errorlevel%==0 (
  echo Compilation et demarrage du serveur SQLite sur http://localhost:8080 ...
  start "" "http://localhost:8080"
  cd /d "%~dp0server"
  dotnet run -c Release
  goto :eof
)

echo [.NET non detecte] Lancement en mode statique sans base SQLite...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
