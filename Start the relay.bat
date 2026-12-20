@echo off
rem Starts the online multiplayer relay for Starfall Reach. Leave this window open while you play.
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python 3 is needed to run the relay. Install it from https://www.python.org/downloads/ and try again.
  pause
  exit /b 1
)
echo Friends join with one of these addresses:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do echo   %%a
echo.
echo Open starfall.html, choose Online multiplayer, then Host a match.
echo Close this window to stop the relay.
echo.
python tools\relay.py
pause
