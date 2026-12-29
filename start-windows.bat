@echo off
rem Double-click to start the screen for the three agents. The first time it also installs what the project needs.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Install the LTS version from https://nodejs.org, then start this file again.
  pause
  exit /b 1
)
if not exist node_modules\@future-agi\omega-core (
  echo Installing, this can take a minute...
  call npm.cmd ci --no-fund --no-audit
  if errorlevel 1 (
    echo The installation did not finish. Check the internet connection and start this file again.
    pause
    exit /b 1
  )
)
start "" /min cmd /c "ping -n 4 127.0.0.1 >nul & start http://localhost:4173"
node omega\screen.mjs
pause
