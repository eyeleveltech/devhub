@echo off
cd /d "%~dp0"
echo Preparing Dev Hub for local use...
call pnpm build
if errorlevel 1 (
  echo Dev Hub could not build. Review the error above.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:3100
call pnpm start
