@echo off
REM ============================================================
REM  pack_edge_prod.bat - Microsoft Edge Add-ons 发布打包
REM
REM  本地优先(Local-First)方案，无后端依赖。
REM  Edge 商店对 manifest 无特殊要求，构建后以 manifest.edge.json
REM  （与主 manifest 同步，无后端权限）覆盖产物，产物压缩。
REM ============================================================

echo ========================================
echo Edge Extension Packaging Script
echo Target: PRODUCTION (Edge Add-ons, Local-First)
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
echo [1/4] Installing dependencies...
call npm install
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Failed to install dependencies
    pause
    exit /b 1
)
echo [OK] Dependencies installed
echo.

REM Sync version from manifest.json to manifest.edge.json / package*.json
echo [2/4] Syncing version across all files...
call npm run sync-version
if %ERRORLEVEL% NEQ 0 (
    echo [WARNING] Failed to sync version, continuing anyway...
)
echo.

REM Build (prod: minified, no backend permissions)
echo [3/4] Building extension (prod)...
call node build.config.js --env=prod
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Build failed
    pause
    exit /b 1
)
echo [OK] Build completed
echo.

REM Replace build manifest with Edge-specific manifest (already synced to local-first)
echo [4/4] Applying Edge-specific manifest...
copy /Y manifest.edge.json pack\out\build\manifest.json >nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Failed to copy Edge manifest
    pause
    exit /b 1
)
echo [OK] Edge manifest applied
echo.

REM Package the extension (with compression)
echo Packaging for Edge Add-ons...
call npm run package
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Packaging failed
    pause
    exit /b 1
)
echo [OK] Package completed
echo.

echo ========================================
echo Edge Packaging completed!
echo ========================================
echo.
echo Output files are in: pack\out
echo   - my-tab-search-v{version}.zip (Edge Add-ons, compressed)
echo.
echo Note: LOCAL-FIRST build, no backend required.
echo.

timeout /t 3 /nobreak
exit