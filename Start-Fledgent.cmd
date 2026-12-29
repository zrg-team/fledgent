@echo off
cd /d "%~dp0"
node dist\cli.mjs ui
if errorlevel 1 pause
