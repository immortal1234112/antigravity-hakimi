@echo off
chcp 65001 >nul
setlocal
pushd "%~dp0"

set "RUNNER_BIN="
if exist "node_modules\electron\dist\electron.exe" (
  set "RUNNER_BIN=node_modules\electron\dist\electron.exe"
) else (
  where node >nul 2>nul
  if errorlevel 1 (
    echo [错误] 未找到 electron.exe 或 node.exe，请先运行 npm install。
    popd
    pause
    exit /b 1
  )
  set "RUNNER_BIN=node"
)

set "ELECTRON_RUN_AS_NODE=1"
set "MANAGER_JS=electron\lifecycleManager.cjs"

if /I "%~1"=="--enable" goto do_enable
if /I "%~1"=="--disable" goto do_disable
if /I "%~1"=="--status" goto do_status

:menu
echo ========================================================
echo   星辰哈基米 · 联动 Antigravity 自动启动与自动关闭设置
echo ========================================================
echo.
"%RUNNER_BIN%" "%MANAGER_JS%" --status --project-root "%CD%"
echo.
echo   [1] 开启：跟随 Antigravity 自动启动 / 自动关闭（含开机后台守护）
echo   [2] 关闭：取消联动并停止后台守护
echo   [3] 刷新当前状态
echo   [0] 退出
echo.
set /p "CHOICE=请输入选项 (1/2/3/0): "

if "%CHOICE%"=="1" goto do_enable
if "%CHOICE%"=="2" goto do_disable
if "%CHOICE%"=="3" goto menu
if "%CHOICE%"=="0" goto end_ok
echo 无效输入，请重新选择。
echo.
goto menu

:do_enable
echo.
echo 正在开启联动守护与开机自启...
"%RUNNER_BIN%" "%MANAGER_JS%" --enable --project-root "%CD%"
if errorlevel 1 (
  echo [失败] 设置过程中发生错误。
) else (
  echo [完成] 已开启！以后启动 Antigravity 将自动拉起桌宠，关闭 Antigravity 将自动退出桌宠。
)
echo.
if "%~1"=="" pause
goto end_ok

:do_disable
echo.
echo 正在关闭联动守护并取消开机自启...
"%RUNNER_BIN%" "%MANAGER_JS%" --disable --project-root "%CD%"
if errorlevel 1 (
  echo [失败] 关闭过程中发生错误。
) else (
  echo [完成] 已关闭联动守护。
)
echo.
if "%~1"=="" pause
goto end_ok

:do_status
"%RUNNER_BIN%" "%MANAGER_JS%" --status --project-root "%CD%"
goto end_ok

:end_ok
popd
endlocal
