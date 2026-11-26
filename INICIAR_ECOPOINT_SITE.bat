@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0..\.runtime\node.exe" (
  set "PATH=%~dp0..\.runtime;%PATH%"
)
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js 24 LTS para Windows x64 e abra este arquivo novamente.
  pause
  exit /b 1
)
for /f %%V in ('node -p "process.versions.node.split('.')[0]"') do set "ECOPOINT_NODE_MAJOR=%%V"
if "%ECOPOINT_NODE_MAJOR%"=="24" (
  node "%~dp0scripts\demo-local.mjs" %*
) else (
  echo Node.js %ECOPOINT_NODE_MAJOR% detectado. Preparando Node.js 24.22.3 para esta janela.
  call npx --yes --package=node@24.22.3 -- node "%~dp0scripts\demo-local.mjs" %*
)
set "ECOPOINT_EXIT=%ERRORLEVEL%"
if not "%ECOPOINT_EXIT%"=="0" (
  echo.
  echo A demonstracao nao foi iniciada ou foi interrompida. Confira a mensagem acima.
  pause
)
exit /b %ECOPOINT_EXIT%
