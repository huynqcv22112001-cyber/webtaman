@echo off
setlocal
chcp 65001 >nul
title Tam An Console - Admin Backend API (http://localhost:5001)

set "ROOT_DIR=%~dp0"
set "ADMIN_BE_DIR=%ROOT_DIR%backend\Store.Admin.Api"

if not exist "%ADMIN_BE_DIR%\Store.Admin.Api.csproj" (
    echo [ERROR] Khong tim thay project Admin Backend tai: "%ADMIN_BE_DIR%"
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
echo  Tam An Console - Admin Backend API (Development)
echo  URL     : http://localhost:5001
echo  Health  : http://localhost:5001/api/health/live
echo  Ready   : http://localhost:5001/api/health/ready
echo  OpenAPI : http://localhost:5001/openapi/v1.json
echo ============================================================
echo.

pushd "%ADMIN_BE_DIR%"
dotnet run --launch-profile http %*
set "EXIT_CODE=%ERRORLEVEL%"
popd

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [ERROR] Admin Backend dung voi ma loi %EXIT_CODE%.
    pause
)

endlocal & exit /b %EXIT_CODE%
