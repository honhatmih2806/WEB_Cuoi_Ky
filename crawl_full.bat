@echo off
setlocal
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
title UteTechStore - crawl_full (Auto Full-Site Crawler)
color 0A

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)

echo ==============================================================================
echo   UTETECHSTORE - CRAWL_FULL (TU DONG CAO TOAN BO DATA 7 TRANG WEB)
echo ==============================================================================
echo.
echo Theo doi tien do truc quan tai: http://localhost:3000/admin (Tab 04)
echo.

"%PY_CMD%" -u "%SCRIPT_DIR%scripts\crawl_full.py" --site all

echo.
echo [HOAN TAT] Da luu toan bo vao data\products_dataset.json va cap nhat Web!
pause
