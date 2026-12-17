@echo off
cd /d "%~dp0"
echo Mansoura Cooling Plant dashboard: http://localhost:5192
start "" http://localhost:5192
python -m http.server 5192
