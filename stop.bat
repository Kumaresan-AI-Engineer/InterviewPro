@echo off
rem Stops the InterviewPro Docker stack (data volumes are kept) and closes windows opened by run-local.bat.
setlocal
cd /d "%~dp0"
taskkill /F /FI "WINDOWTITLE eq InterviewPro API*" >nul 2>&1
taskkill /F /FI "WINDOWTITLE eq InterviewPro Web*" >nul 2>&1
taskkill /F /FI "WINDOWTITLE eq InterviewPro Worker*" >nul 2>&1
docker compose --profile mongo down
echo InterviewPro stopped. Your data is kept in Docker volumes - delete it with:  docker compose down -v
endlocal
