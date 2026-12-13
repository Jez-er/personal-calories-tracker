@echo off
rem Запуск однією командою: run.bat   (або run.bat --demo — з тестовими даними)
cd /d "%~dp0"
if "%1"=="--demo" set DEMO=1
docker compose up --build -d || exit /b 1
timeout /t 8 >nul
start http://localhost:3000
