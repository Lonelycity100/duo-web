@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  多分宝学情分析面板 - 手机访问模式
echo  服务会监听 0.0.0.0:8790，同一 Wi-Fi 下的手机可访问。
echo  首次运行请在 Windows 防火墙提示中允许 Node.js（专用网络）。
echo.
set HOST=0.0.0.0
node server.js
if errorlevel 1 (
  echo.
  echo  启动失败：请确认已安装 Node.js 18 或更高版本（https://nodejs.org）。
  pause
)
