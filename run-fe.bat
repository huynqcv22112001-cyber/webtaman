@echo off
setlocal
chcp 65001 >nul
title Tam An StoreWeb - Storefront Frontend (http://localhost:5173)

set "ROOT_DIR=%~dp0"
set "FE_DIR=%ROOT_DIR%frontend"

if not exist "%FE_DIR%\package.json" (
    echo [ERROR] Khong tim thay thu muc Storefront Frontend tai: "%FE_DIR%"
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Khong tim thay Node.js / npm trong PATH. Vui long cai Node.js 22+.
    pause
    exit /b 1
)

pushd "%FE_DIR%"

if not exist "node_modules" (
    echo [INFO] Chua co node_modules, dang chay npm install...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install that bai.
        popd
        pause
        exit /b 1
    )
)

echo ============================================================
echo  Tam An StoreWeb - Storefront Frontend (Vite Dev Server)
echo  URL       : http://localhost:5173
echo  API Proxy : /api -^> http://localhost:8787 (Storefront Worker)
echo ============================================================
echo.

call npm run dev %*
set "EXIT_CODE=%ERRORLEVEL%"
popd

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] Storefront Frontend dung voi ma loi %EXIT_CODE%.
    pause
)

endlocal & exit /b %EXIT_CODE%
