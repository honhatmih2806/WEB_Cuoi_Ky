@echo off
setlocal
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
title UteTechStore - Auto Crawl 24H (7 Sites)
color 0E

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)

echo ==============================================================================
echo   UTETECHSTORE - TU DONG CAO FULL DATA 24H (7 TRANG WEB)
echo ==============================================================================
echo.

"%PY_CMD%" -u "%SCRIPT_DIR%scripts\crawl_all.py" --loop-24h --interval-hours 4
pause
