@echo off
rem ===========================================================================================
rem  InterviewPro - DEVELOPER mode: the UI updates in the browser by itself whenever you save a file.
rem  Backend services (API, worker, Redis, MinIO, Qdrant) keep running in Docker; ONLY the web app is
rem  replaced by a Next.js dev server on this machine (hot reload). The Docker "web" container serves a
rem  frozen production build, so it never shows code changes until it is rebuilt - this avoids that.
rem  Go back to the all-Docker version with run.bat.
rem ===========================================================================================
setlocal
cd /d "%~dp0"
if "%WEB_PORT%"=="" set "WEB_PORT=3000"

docker info >nul 2>&1
if errorlevel 1 (
    echo Docker is not running. Start Docker Desktop, then run this again.
    exit /b 1
)

echo Starting the backend services in Docker (without the web container)...
docker compose up -d api worker redis minio qdrant
if errorlevel 1 exit /b 1
docker compose stop web >nul 2>&1

cd /d "%~dp0frontend"
if not exist node_modules (
    echo Installing frontend dependencies...
    call npm install || exit /b 1
)
echo.
echo Web (hot reload): http://localhost:%WEB_PORT%   - edit a file in frontend\src and the page refreshes on its own.
set "NEXT_PUBLIC_API_URL=http://localhost:8001/api/v1"
start "InterviewPro Web" cmd /k "npm run dev -- -p %WEB_PORT%"
endlocal
