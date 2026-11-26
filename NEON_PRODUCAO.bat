@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0NEON_PRODUCAO.ps1" %*
set "ECOPOINT_RESULT=%ERRORLEVEL%"
pause
exit /b %ECOPOINT_RESULT%
