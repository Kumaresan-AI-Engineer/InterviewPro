@echo off
rem ===========================================================================================
rem  InterviewPro - build and start the WHOLE stack in Docker:
rem    web (Next.js) | API (FastAPI) | Celery worker | Redis | MinIO | Qdrant  (+ MongoDB if you have none)
rem  First run builds the images and downloads the AI models (several minutes). Later runs start fast.
rem  Stop with stop.bat.  For a no-Docker developer setup use run-local.bat.
rem ===========================================================================================
setlocal
cd /d "%~dp0"
if "%API_PORT%"=="" set "API_PORT=8001"
if "%WEB_PORT%"=="" set "WEB_PORT=3000"

echo === InterviewPro: building and starting the full stack in Docker ===

docker info >nul 2>&1
if errorlevel 1 (
    echo.
    echo Docker is not running. Start Docker Desktop, wait until it says "running", then run this again.
    exit /b 1
)

if not exist backend\.env (
    if exist backend\.env.example copy backend\.env.example backend\.env >nul
    echo Created backend\.env from .env.example - set OPENAI_API_KEY / OPENAI_BASE_URL / OPENAI_MODEL in it for the AI agents.
)

rem ---- clear containers left over from an earlier failed/interrupted start (running ones are untouched)
docker compose --profile mongo rm -f >nul 2>&1

rem ---- ports must be free (a previous run-local.bat or dev server on the same port would clash) - unless our own stack is already running
set "RUNNING="
for /f %%C in ('docker compose ps --status running -q 2^>nul') do set "RUNNING=1"
if defined RUNNING goto :portsok
for %%P in (%API_PORT% %WEB_PORT% 6379 9000 9001 6333) do (
    powershell -NoProfile -Command "if (Get-NetTCPConnection -State Listen -LocalPort %%P -ErrorAction SilentlyContinue) { exit 1 }" >nul 2>&1
    if errorlevel 1 (
        echo.
        echo Port %%P is already in use. Run stop.bat first ^(it closes old InterviewPro windows and containers^), or free that port, then run this again.
        exit /b 1
    )
)

:portsok

rem ---- MongoDB: use the one already on this machine (keeps your data); otherwise start the bundled container
set "PROFILE="
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1',27017); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 (
    echo No MongoDB found on localhost:27017 - starting the bundled MongoDB container.
    set "MONGODB_URI=mongodb://mongo:27017"
    set "PROFILE=--profile mongo"
) else (
    echo Using your MongoDB on localhost:27017 ^(from the containers via host.docker.internal^).
)

docker compose %PROFILE% up -d --build
if errorlevel 1 goto :error

echo.
echo Waiting for the API ^(the first start downloads the embedding and reranker models - up to a few minutes^)...
powershell -NoProfile -Command "$u='http://localhost:%API_PORT%/health'; for ($i=0; $i -lt 150; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 $u; if ($r.StatusCode -eq 200) { Write-Host ('API is up: ' + $r.Content); exit 0 } } catch {}; Start-Sleep -Seconds 2 }; exit 1"
if errorlevel 1 (
    echo The API did not become healthy in time. See the logs:  docker compose logs api
    goto :error
)

echo.
echo ================================ InterviewPro is running ================================
echo   Web app        http://localhost:%WEB_PORT%
echo   API + docs     http://localhost:%API_PORT%/docs
echo   MinIO console  http://localhost:9001      ^(user: iipminio^)
echo   Qdrant         http://localhost:6333/dashboard
echo   Logs           docker compose logs -f api worker
echo   Stop           stop.bat
echo =========================================================================================
endlocal
exit /b 0

:error
echo.
echo Start-up failed. Check:  docker compose ps   and   docker compose logs
endlocal
exit /b 1
