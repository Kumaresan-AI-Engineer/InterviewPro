from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .core.config import get_settings
from .core.db import db_state, init_db
from .modules.ai_settings.router import router as ai_settings_router
from .modules.analytics.router import router as analytics_router
from .modules.auth.router import router as auth_router
from .modules.companies.router import router as companies_router
from .modules.developers.router import router as developers_router
from .modules.interviews.router import router as interviews_router
from .modules.mock_interviews.router import router as mock_router
from .modules.preparation.router import router as preparation_router
from .modules.questions.router import router as questions_router
from .modules.resumes.router import router as resumes_router
from .modules.resumes.workflow import router as resume_workflow_router
from .modules.search.router import router as search_router
from .modules.submissions.router import router as submissions_router
from .modules.system.router import router as system_router
from .modules.users.router import router as users_router

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("iip")


@asynccontextmanager
async def lifespan(_: FastAPI):
    s = get_settings()
    await init_db()
    if s.environment == "production" and s.jwt_secret.startswith("change-me"):
        raise RuntimeError("JWT_SECRET must be set to a strong random value in production")
    if s.seed_on_startup:
        from .seed.seed import seed_if_empty

        await seed_if_empty()
    if s.resume_warmup:
        import asyncio

        from .modules.resumes import vectorstore

        asyncio.get_running_loop().run_in_executor(None, vectorstore.warm_up)  # background: the API is ready immediately
    log.info("API ready (database mode: %s)", db_state.mode)
    yield


def create_app() -> FastAPI:
    s = get_settings()
    app = FastAPI(title=s.app_name, version="1.0.0", lifespan=lifespan, docs_url="/docs", openapi_url="/openapi.json")
    app.add_middleware(CORSMiddleware, allow_origins=s.cors_origin_list, allow_credentials=True, allow_methods=["*"], allow_headers=["*"], expose_headers=["Content-Disposition"])  # the browser must be allowed to read the download file name

    @app.exception_handler(RequestValidationError)
    async def validation_handler(_: Request, exc: RequestValidationError):
        errs = [{"field": ".".join(str(p) for p in e["loc"] if p != "body"), "message": e["msg"]} for e in exc.errors()]
        first = errs[0] if errs else {"field": "", "message": "Invalid request"}
        return JSONResponse(status_code=422, content={"detail": f"{first['field']}: {first['message']}".strip(": "), "errors": errs})

    @app.get("/health", tags=["system"])
    async def health():
        return {"status": "ok", "database": db_state.mode}

    for r in (auth_router, users_router, companies_router, developers_router, interviews_router, submissions_router, questions_router, search_router,
              preparation_router, mock_router, analytics_router, system_router, resumes_router, resume_workflow_router, ai_settings_router):
        app.include_router(r, prefix=s.api_prefix)
    return app


app = create_app()
