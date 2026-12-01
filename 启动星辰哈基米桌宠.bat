@echo off
setlocal
pushd "%~dp0"

set "NEED_BUILD=0"
if not exist "dist\index.html" set "NEED_BUILD=1"
if not exist "dist\minigame\index.html" set "NEED_BUILD=1"
if "%NEED_BUILD%"=="1" (
  echo Building Cyber Hajimi Pet...
  call npm.cmd run build
  if errorlevel 1 (
    echo Build failed.
    popd
    pause
    exit /b 1
  )
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo Electron binary not found. Please run npm install first.
  popd
  pause
  exit /b 1
)

echo Launching Cyber Hajimi Pet...
start "" "node_modules\electron\dist\electron.exe" "."
popd
endlocal
