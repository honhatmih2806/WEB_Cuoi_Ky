@echo off
setlocal
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
title UteTechStore - Full Multi-Site Auto Crawl 24H
color 0E

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)

echo ==============================================================================
echo   UTETECHSTORE - TU DONG CAO FULL DATA LIEN TUC 24H (MULTI-SITE)
echo ==============================================================================
echo.
echo Chu ky cap nhat: Moi 4 gio tu dong cao lai toan bo cac trang.
echo Nhan Ctrl+C neu ban muon dung som.
echo.

"%PY_CMD%" "%SCRIPT_DIR%scripts\crawl_nguyencongpc.py" --loop-24h --interval-hours 4
pause
