@echo off
REM ============================================================
REM  pack_pre_prod.bat - 预发布 / 本地测试打包
REM
REM  本地优先(Local-First)方案，无后端依赖。
REM  与 prod 相同（压缩构建），仅保留 manifest key ——
REM  使扩展 ID 保持稳定，适合商店上架前在本机实测、
REM  校验快捷键与数据迁移，不影响已安装扩展的数据。
REM ============================================================

echo ========================================
echo Chrome Extension Packaging Script
echo Target: PRE-PRODUCTION (stable ID, Local-First)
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

REM Build (prod-minified, KEEP manifest key so extension ID stays stable)
echo [2/3] Building extension (prod, keep-key, stable ID)...
call node build.config.js --env=prod --keep-key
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
echo Pre-production packaging completed!
echo ========================================
echo.
echo Output files are in: pack\out
echo   - my-tab-search-v{version}.zip (stable ID, compressed)
echo   - my-tab-search-v{version}.crx (local install)
echo.
echo Note: LOCAL-FIRST build. Extension ID is STABLE (key preserved).
echo       Use for local testing before store submission.
echo.

timeout /t 3 /nobreak
exit