from __future__ import annotations

import secrets
import time
from collections import defaultdict
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, Field

from ...core.config import get_settings
from ...core.db import OrgRepo, get_db
from ...core.deps import CtxDep
from ...core.security import create_access_token, hash_password, verify_password
from ...core.utils import initials, new_id, now, serialize

router = APIRouter(prefix="/auth", tags=["auth"])

_fails: dict[str, list[float]] = defaultdict(list)  # naive in-process brute-force guard (use Redis in multi-node deployments)
MAX_FAILS, WINDOW_S = 6, 300


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)
    remember: bool = False


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)


class ForgotIn(BaseModel):
    email: EmailStr


class SSOCallbackIn(BaseModel):
    code: str
    state: str


def user_out(u: dict, org: dict | None = None) -> dict:
    out = serialize(u)
    out["initials"] = initials(u.get("name", ""))
    if org:
        out["organization"] = {"id": org["_id"], "name": org["name"], "slug": org["slug"]}
    return out


async def _org_for(user: dict) -> dict | None:
    return await get_db()["organizations"].find_one({"_id": user["organization_id"]})


def _check_rate(key: str) -> None:
    t = time.time()
    _fails[key] = [x for x in _fails[key] if t - x < WINDOW_S]
    if len(_fails[key]) >= MAX_FAILS:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed attempts. Try again in a few minutes.")


def _token_response(user: dict, org: dict | None, remember: bool = False) -> dict:
    token, ttl = create_access_token(user["_id"], user["organization_id"], user["role"], remember)
    return {"access_token": token, "token_type": "bearer", "expires_in": ttl, "user": user_out(user, org)}


@router.post("/login")
async def login(body: LoginIn, request: Request):
    key = f"{request.client.host if request.client else '?'}:{body.email.lower()}"
    _check_rate(key)
    user = await get_db()["users"].find_one({"email": body.email.lower()})  # login is the only cross-tenant lookup; org comes from the user record
    if not user or not user.get("is_active", True) or not verify_password(body.password, user.get("password_hash")):
        _fails[key].append(time.time())
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    _fails.pop(key, None)
    await get_db()["users"].update_one({"_id": user["_id"]}, {"$set": {"last_login": now()}})
    org = await _org_for(user)
    return _token_response(user, org, body.remember)


@router.post("/register", status_code=201)
async def register(body: RegisterIn):
    s = get_settings()
    if not s.allow_self_registration:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Self-registration is disabled. Contact your administrator.")
    db = get_db()
    org = await db["organizations"].find_one({"slug": s.default_organization_slug})
    if not org:
        raise HTTPException(500, "Default organisation is not configured")
    email = body.email.lower()
    if await db["users"].find_one({"email": email}):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    user = await OrgRepo("users", org["_id"]).insert({
        "email": email, "name": body.name.strip(), "password_hash": hash_password(body.password), "role": "employee", "is_active": True,
        "avatar_color": secrets.choice(["#6366f1", "#8b5cf6", "#0ea5e9", "#14b8a6", "#f59e0b", "#ec4899"]), "designation": "Software Engineer", "auth_provider": "password",
    })
    return _token_response(user, org)


@router.post("/forgot-password")
async def forgot_password(body: ForgotIn):
    # Always the same response (no account enumeration). Email delivery is intentionally not wired in this build.
    return {"message": "If an account exists for that email, password reset instructions will be sent. (Email delivery is not configured in this deployment - contact your administrator.)"}


@router.get("/me")
async def me(ctx: CtxDep):
    org = await _org_for(ctx.user)
    return user_out(ctx.user, org)


@router.get("/sso/config")
async def sso_config():
    s = get_settings()
    return {"enabled": s.sso_configured, "provider_name": s.sso_provider_name, "requested": s.sso_enabled,
            "hint": None if s.sso_configured else "ERP / SSO is not configured. Set the SSO_* environment variables on the API (see .env.example)."}


_states: dict[str, float] = {}


@router.get("/sso/login")
async def sso_login():
    s = get_settings()
    if not s.sso_configured:
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "ERP / SSO is not configured on this deployment.")
    state = secrets.token_urlsafe(24)
    _states[state] = time.time() + 600
    params = {"response_type": "code", "client_id": s.sso_client_id, "redirect_uri": s.sso_redirect_uri, "scope": s.sso_scopes, "state": state}
    return {"authorize_url": f"{s.sso_authorize_url}?{urlencode(params)}", "state": state}


@router.post("/sso/callback")
async def sso_callback(body: SSOCallbackIn):
    s = get_settings()
    if not s.sso_configured:
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "ERP / SSO is not configured on this deployment.")
    exp = _states.pop(body.state, 0)
    if exp < time.time():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid or expired SSO state")
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            tok = await c.post(s.sso_token_url, data={"grant_type": "authorization_code", "code": body.code, "redirect_uri": s.sso_redirect_uri,
                                                      "client_id": s.sso_client_id, "client_secret": s.sso_client_secret})
            tok.raise_for_status()
            info = await c.get(s.sso_userinfo_url, headers={"Authorization": f"Bearer {tok.json()['access_token']}"})
            info.raise_for_status()
            claims = info.json()
    except (httpx.HTTPError, KeyError) as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"SSO provider error: {exc.__class__.__name__}") from exc
    email = (claims.get(s.sso_email_claim) or "").lower()
    if not email:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "SSO provider did not return an email address")
    db = get_db()
    user = await db["users"].find_one({"email": email})
    org = await db["organizations"].find_one({"slug": s.default_organization_slug})
    if not user:
        user = await OrgRepo("users", org["_id"]).insert({
            "_id": new_id(), "email": email, "name": claims.get(s.sso_name_claim) or email.split("@")[0], "role": "employee", "is_active": True,
            "avatar_color": "#6366f1", "designation": "Software Engineer", "auth_provider": "sso", "password_hash": None,
        })
    elif not user.get("is_active", True):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Account disabled")
    return _token_response(user, org)
