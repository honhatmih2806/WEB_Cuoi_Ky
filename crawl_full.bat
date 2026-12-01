@echo off
setlocal
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
title UteTechStore - crawl_full (Full-Site Data Crawler)
color 0A

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

if exist "%SCRIPT_DIR%.venv\Scripts\python.exe" (
    set "PY_CMD=%SCRIPT_DIR%.venv\Scripts\python.exe"
) else (
    set "PY_CMD=python"
)

echo ==============================================================================
echo   UTETECHSTORE - CRAWL_FULL (CAO TOAN BO DU LIEU SITEMAP CUA TUNG TRANG WEB)
echo ==============================================================================
echo.
echo   [0] Cao FULL tat ca 7 trang web (Mac dinh - Nhan Enter de chay ngay)
echo   [1] nguyencongpc.vn
echo   [2] tinhocngoisao.com
echo   [3] gearvn.com
echo   [4] memoryzone.com.vn
echo   [5] phongvu.vn
echo   [6] cellphones.com.vn
echo   [7] thegioididong.com
echo.
set "CHOICE=0"
set /p CHOICE="Chon trang web muon cao het data (0-7, mac dinh 0): "

set "TARGET=all"
if "%CHOICE%"=="1" set "TARGET=nguyencongpc.vn"
if "%CHOICE%"=="2" set "TARGET=tinhocngoisao.com"
if "%CHOICE%"=="3" set "TARGET=gearvn.com"
if "%CHOICE%"=="4" set "TARGET=memoryzone.com.vn"
if "%CHOICE%"=="5" set "TARGET=phongvu.vn"
if "%CHOICE%"=="6" set "TARGET=cellphones.com.vn"
if "%CHOICE%"=="7" set "TARGET=thegioididong.com"

echo.
echo [BAT DAU] Dang cao toan bo du lieu tu: %TARGET% ...
echo Theo doi tien do truc quan tai: http://localhost:3000/admin (Tab 04)
echo.

"%PY_CMD%" -u "%SCRIPT_DIR%scripts\crawl_full.py" --site %TARGET%

echo.
echo [HOAN TAT] Da luu toan bo vao data\products_dataset.json va cap nhat Web!
pause
