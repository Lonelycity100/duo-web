@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  多分宝学情分析面板
echo  正在启动本地服务...
echo.
node server.js
if errorlevel 1 (
  echo.
  echo  启动失败：请确认已安装 Node.js 18 或更高版本（https://nodejs.org）。
  pause
)
