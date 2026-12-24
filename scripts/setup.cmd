@echo off
rem One-shot setup: imports the schema (replaces data) and builds the frontend.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
