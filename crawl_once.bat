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
echo   UTETECHSTORE - CAO FULL DATA 7 TRANG WEB VAO DATA\PRODUCTS_DATASET.JSON
echo ==============================================================================
echo.

"%PY_CMD%" -u "%SCRIPT_DIR%scripts\crawl_all.py"

echo.
echo [HOAN TAT] Da luu vao data\products_dataset.json va nap len Web!
pause
