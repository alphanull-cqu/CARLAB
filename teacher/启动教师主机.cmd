@echo off
setlocal
cd /d "%~dp0"
if not exist "bin\room.cjs" (echo Please build the teacher bundle first. & pause & exit /b 1)
if exist "node.exe" ("node.exe" "bin\room.cjs" --lan --open) else (node "bin\room.cjs" --lan --open)
pause
