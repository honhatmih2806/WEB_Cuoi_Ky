@echo off
setlocal
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
title UteTechStore - Full Multi-Site Crawler (1-Click)
color 0A

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)

echo ==============================================================================
echo   UTETECHSTORE - CAO FULL DATA TAT CA DANH MUC VA PHAN TRANG (MULTI-SITE)
echo ==============================================================================
echo.

"%PY_CMD%" "%SCRIPT_DIR%scripts\crawl_nguyencongpc.py"

echo.
echo [HOAN TAT] Toan bo du lieu da duoc luu vao data\products_dataset.json va nap len Web!
pause
