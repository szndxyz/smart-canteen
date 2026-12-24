@echo off
rem Builds the SPA and copies it into backend\public.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" %*
