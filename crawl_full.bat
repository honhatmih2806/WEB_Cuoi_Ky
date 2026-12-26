@echo off
setlocal
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
title UteTechStore - crawl_full

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)

rem Crawler chạy im lặng; xem tiến độ tại /admin, xem log chi tiết trong data\crawl_full.log.
"%PY_CMD%" -u "%SCRIPT_DIR%scripts\crawl_full.py" --site all >nul 2>&1
if errorlevel 1 exit /b %ERRORLEVEL%
exit /b 0
