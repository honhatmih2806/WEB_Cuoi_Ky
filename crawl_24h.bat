@echo off
setlocal
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
title UteTechStore - Auto Crawl 24H (nguyencongpc.vn)
color 0E

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)

echo ==============================================================================
echo   UTETECHSTORE - TU DONG CAO VA CAP NHAT GIA 24H (NGUYENCONGPC.VN)
echo ==============================================================================
echo.
echo Chu ky cap nhat: Moi 2 gio se tu dong cao va dong bo len Website.
echo Nhan Ctrl+C neu ban muon dung som.
echo.

"%PY_CMD%" "%SCRIPT_DIR%scripts\crawl_nguyencongpc.py" --limit 4 --loop-24h --interval-hours 2
pause
