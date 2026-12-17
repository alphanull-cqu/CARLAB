@echo off
setlocal
cd /d "%~dp0"
node.exe bin\league.cjs serve
if errorlevel 1 pause
endlocal
