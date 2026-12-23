@echo off
title Smart Canteen Server
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-firewall.ps1"
python serve.py %1
pause
