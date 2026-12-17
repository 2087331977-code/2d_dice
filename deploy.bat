@echo off
chcp 65001 >nul
setlocal
set "HAS_ARGS=0"
if not "%~1"=="" set "HAS_ARGS=1"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\deploy.ps1" %*
set "EXIT_CODE=%ERRORLEVEL%"
if "%HAS_ARGS%"=="0" pause
exit /b %EXIT_CODE%
