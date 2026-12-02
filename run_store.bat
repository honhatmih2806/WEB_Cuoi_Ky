@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"
set "DISABLE_SQLALCHEMY_CEXT=1"
if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)
"%PY_CMD%" "%SCRIPT_DIR%scripts\start_servers.py" >nul 2>&1
