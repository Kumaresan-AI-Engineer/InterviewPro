@echo off
rem Developer setup WITHOUT Docker for the app itself: API + Celery worker + web run as local windows.
rem Redis / MinIO / Qdrant are optional - without them the app falls back to in-process jobs, local files and embedded Qdrant.
setlocal
set "ROOT=%~dp0"

echo === InterviewPro (local, no Docker): starting API, worker and web ===

rem ---- Backend (FastAPI on :8001)
cd /d "%ROOT%backend"
if not exist .venv (
    echo Creating Python virtual environment...
    python -m venv .venv || goto :error
    call .venv\Scripts\activate.bat
    pip install -r requirements-dev.txt || goto :error
    playwright install chromium
) else (
    call .venv\Scripts\activate.bat
)
if not exist .env if exist .env.example copy .env.example .env >nul
start "InterviewPro API" cmd /k "cd /d %ROOT%backend && call .venv\Scripts\activate.bat && uvicorn app.main:app --reload --port 8001"
rem ---- Celery worker (used only when Redis + MongoDB are reachable; the API detects a live worker automatically)
start "InterviewPro Worker" cmd /k "cd /d %ROOT%backend && call .venv\Scripts\activate.bat && celery -A app.ai.dispatch.celery_app worker --pool=solo -l info"

rem ---- Frontend (Next.js on :3000)
cd /d "%ROOT%frontend"
if not exist node_modules (
    echo Installing frontend dependencies...
    call npm install || goto :error
)
if not exist .env.local if exist .env.example copy .env.example .env.local >nul
start "InterviewPro Web" cmd /k "cd /d %ROOT%frontend && npm run dev"

echo.
echo API:  http://localhost:8001
echo Web:  http://localhost:3000
echo Close the spawned windows to stop.
endlocal
exit /b 0

:error
echo Setup failed.
endlocal
exit /b 1
