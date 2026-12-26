(.venv) PS C:\Hk1_Dot1\Web\Cuoi_Ky\Cuoi_Ky> .\crawl_monitors.bat
(.venv) PS C:\Hk1_Dot1\Web\Cuoi_Ky\Cuoi_Ky> .\crawl_monitors.bat
(.venv) PS C:\Hk1_Dot1\Web\Cuoi_Ky\Cuoi_Ky> 
@echo off
setlocal
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
title UteTechStore - crawl monitors

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)

rem Chi crawl hai danh muc man hinh moi; xem ket qua tai data\crawl_status.json va /admin.
"%PY_CMD%" -u "%SCRIPT_DIR%scripts\crawl_full.py" --site monitors >nul 2>&1
if errorlevel 1 exit /b %ERRORLEVEL%
exit /b 0
