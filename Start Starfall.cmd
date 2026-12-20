@echo off
setlocal
cd /d "%~dp0"
set "NODE_EXE="
for %%N in (node.exe) do set "NODE_EXE=%%~$PATH:N"
if not defined NODE_EXE for /f "usebackq delims=" %%N in (`powershell.exe -NoProfile -Command "Get-AppxPackage 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1"`) do set "NODE_EXE=%%N"
if not defined NODE_EXE (
  echo Install Node.js 24 from https://nodejs.org/ and reopen this launcher.
  goto failed
)
"%NODE_EXE%" tools\start.cjs
if errorlevel 1 goto failed
exit /b 0
:failed
pause
exit /b 1
