@echo off
rem Starts Smart Canteen (MySQL if needed, builds, serves SPA + API on http://127.0.0.1:8080).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" %*
