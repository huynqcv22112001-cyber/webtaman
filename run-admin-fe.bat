@echo off
setlocal
chcp 65001 >nul
title Tam An Console - Admin Frontend (http://localhost:5174)

set "ROOT_DIR=%~dp0"
set "ADMIN_FE_DIR=%ROOT_DIR%admin-frontend"

if not exist "%ADMIN_FE_DIR%\package.json" (
    echo [ERROR] Khong tim thay thu muc Admin Frontend tai: "%ADMIN_FE_DIR%"
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Khong tim thay Node.js / npm trong PATH. Vui long cai Node.js 22+.
    pause
    exit /b 1
)

pushd "%ADMIN_FE_DIR%"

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
echo  Tam An Console - Admin Frontend (Vite Dev Server)
echo  Admin URL  : http://localhost:5174
echo  API Proxy  : /api -^> http://localhost:8788 (Admin Worker)
echo  Storefront : http://localhost:5173
echo ============================================================
echo.

call npm run dev %*
set "EXIT_CODE=%ERRORLEVEL%"
popd

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] Admin Frontend dung voi ma loi %EXIT_CODE%.
    pause
)

endlocal & exit /b %EXIT_CODE%
