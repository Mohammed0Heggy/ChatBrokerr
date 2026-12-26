@echo off
set "MOCK_FILE=%~dp0src\mock\server.js"
if exist "%MOCK_FILE%" del "%MOCK_FILE%"
if exist "%~dp0src\mock" rmdir "%~dp0src\mock" 2>nul
