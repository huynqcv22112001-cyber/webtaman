@echo off
setlocal
chcp 65001 >nul
title Tam An StoreWeb - Storefront Backend API (http://localhost:5000)

set "ROOT_DIR=%~dp0"
set "BE_DIR=%ROOT_DIR%backend\Store.Api"

if not exist "%BE_DIR%\Store.Api.csproj" (
    echo [ERROR] Khong tim thay project Storefront Backend tai: "%BE_DIR%"
    pause
    exit /b 1
)

where dotnet >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Khong tim thay .NET SDK trong PATH. Vui long cai .NET 10 SDK.
    pause
    exit /b 1
)

echo ============================================================
echo  Tam An StoreWeb - Storefront Backend API (Development)
echo  URL     : http://localhost:5000
echo  Health  : http://localhost:5000/api/health/live
echo  Ready   : http://localhost:5000/api/health/ready
echo  OpenAPI : http://localhost:5000/openapi/v1.json
echo ============================================================
echo.

pushd "%BE_DIR%"
dotnet run --launch-profile http %*
set "EXIT_CODE=%ERRORLEVEL%"
popd

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] Storefront Backend dung voi ma loi %EXIT_CODE%.
    pause
)

endlocal & exit /b %EXIT_CODE%
