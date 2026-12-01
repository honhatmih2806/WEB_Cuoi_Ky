@echo off
setlocal
chcp 65001 >nul
title UteTechStore — Cao Data 1-Click (nguyencongpc.vn)
color 0A

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)

echo ==============================================================================
echo   UTETECHSTORE - CAO DATA SAN PHAM & LINH KIEN TU NGUYENCONGPC.VN (1-CLICK)
echo ==============================================================================
echo.

"%PY_CMD%" "%SCRIPT_DIR%scripts\crawl_nguyencongpc.py" --limit 4

echo.
echo [HOAN TAT] Du lieu da duoc luu vao data\products_dataset.json va nap len Web!
pause
