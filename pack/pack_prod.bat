@echo off
REM ============================================================
REM  pack_prod.bat - Chrome Web Store 正式发布打包
REM
REM  本地优先(Local-First)方案，无后端依赖。
REM  正式发布包：移除 manifest key（扩展 ID 由商店分配），产物压缩。
REM  适用于 CWS 正式提交。
REM ============================================================

echo ========================================
echo Chrome Extension Packaging Script
echo Target: PRODUCTION (Chrome Web Store)
echo (Local-First, no backend)
echo ========================================
echo.

REM Check if Node.js is installed
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js is not installed.
    echo Please install Node.js from https://nodejs.org
    pause
    exit /b 1
)
echo [OK] Node.js is installed
echo.

REM Change to chrome-extension directory (parent of pack directory)
cd /d %~dp0..
echo Current directory: %CD%
echo.

REM Install dependencies
echo [1/3] Installing dependencies...
call npm install
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Failed to install dependencies
    pause
    exit /b 1
)
echo [OK] Dependencies installed
echo.

REM Build (prod: minified, removes manifest key for store-assigned ID)
echo [2/3] Building extension (prod, no key)...
call node build.config.js --env=prod
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Build failed
    pause
    exit /b 1
)
echo [OK] Build completed
echo.

REM Package (with compression)
echo [3/3] Packaging extension (compressed)...
call npm run package
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Packaging failed
    pause
    exit /b 1
)
echo [OK] Package completed
echo.

echo ========================================
echo Production packaging completed!
echo ========================================
echo.
echo Output files are in: pack\out
echo   - my-tab-search-v{version}.zip (CWS, no key, compressed)
echo   - my-tab-search-v{version}.crx (local install)
echo.
echo Note: This is a LOCAL-FIRST build, no backend required.
echo.

timeout /t 3 /nobreak
exit