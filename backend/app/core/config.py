from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All runtime configuration. Everything is overridable through environment variables / .env."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Interview Intelligence Portal"
    environment: Literal["development", "staging", "production"] = "development"
    api_prefix: str = "/api/v1"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # --- Auth ---
    jwt_secret: str = "change-me-in-production-please-use-a-long-random-string"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 12
    jwt_expire_minutes_remember: int = 60 * 24 * 14
    allow_self_registration: bool = True
    default_organization_slug: str = "northwind"

    # --- MongoDB ---
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db: str = "interview_intelligence"
    # When false (default for local dev) the API falls back to an in-memory Mongo-compatible store
    # if MongoDB is unreachable. Set to true in production so a misconfigured DB is a hard failure.
    require_mongodb: bool = False
    seed_on_startup: bool = True

    # --- Redis / Celery ---
    redis_url: str = "redis://localhost:6379/0"
    use_celery: bool = True  # only used when Redis AND a persistent MongoDB are reachable

    # --- AI providers ---
    llm_provider: Literal["demo", "openai", "anthropic"] = "demo"
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-sonnet-5-5"
    embedding_provider: Literal["demo", "openai"] = "demo"
    openai_embedding_model: str = "text-embedding-3-small"
    duplicate_threshold: float = 0.84
    review_confidence_threshold: float = 0.65

    settings_encryption_key: str = ""  # encrypts API keys saved in Settings; empty -> derived from JWT_SECRET (set it explicitly in production)

    # --- Resume Intelligence ---
    resume_storage_dir: str = "data/resumes"  # private local object store (demo mode); MinIO backend planned
    minio_endpoint: str = ""  # e.g. localhost:9000 - empty keeps files on local disk (RESUME_STORAGE_DIR)
    minio_access_key: str = ""
    minio_secret_key: str = ""
    minio_bucket: str = "iip-resumes"
    minio_secure: bool = False
    resume_pdf_engine: Literal["playwright", "fpdf"] = "playwright"  # playwright = HTML/CSS -> Chromium; falls back to fpdf2 if unavailable
    resume_embedder: Literal["fastembed", "hash"] = "fastembed"  # "hash" = offline lexical fallback (tests / no model download)
    resume_embedding_model: str = "BAAI/bge-small-en-v1.5"
    resume_reranker_model: str = "BAAI/bge-reranker-v2-m3-int8"  # int8 ONNX build of bge-reranker-v2-m3 (0.57 GB); "BAAI/bge-reranker-v2-m3" = full fp32 (2.3 GB); "" disables
    qdrant_url: str = ""  # empty -> embedded local Qdrant stored in qdrant_path (no server needed)
    qdrant_api_key: str = ""
    qdrant_path: str = "data/qdrant"
    dense_top_k: int = 50
    bm25_top_k: int = 50
    rerank_top_k: int = 10  # chunks sent to the cross-encoder (cost grows linearly: ~0.3 s each on CPU after truncation)
    rerank_query_chars: int = 500
    rerank_chunk_chars: int = 600
    match_top_k: int = 20  # resumes scored by the Matching agent in a whole-repository JD search
    resume_warmup: bool = True  # preload models + Chromium in the background at API start
    resume_match_threshold: float = 0.5  # default JD compatibility threshold (admin-configurable)

    # --- ChatGPT share-link retrieval (public links only, never bypasses access controls) ---
    chatgpt_link_fetch_enabled: bool = True
    chatgpt_link_timeout_s: float = 8.0

    # --- ERP / SSO (generic OIDC / OAuth2 authorization-code flow) ---
    sso_enabled: bool = False
    sso_provider_name: str = "ERP"
    sso_authorize_url: str = ""
    sso_token_url: str = ""
    sso_userinfo_url: str = ""
    sso_client_id: str = ""
    sso_client_secret: str = ""
    sso_redirect_uri: str = "http://localhost:3000/auth/sso/callback"
    sso_scopes: str = "openid profile email"
    sso_email_claim: str = "email"
    sso_name_claim: str = "name"

    max_upload_mb: int = 8

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def sso_configured(self) -> bool:
        return bool(
            self.sso_enabled
            and self.sso_authorize_url
            and self.sso_token_url
            and self.sso_userinfo_url
            and self.sso_client_id
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
