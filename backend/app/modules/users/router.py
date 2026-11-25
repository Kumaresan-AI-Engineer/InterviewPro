from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ...core.deps import AdminDep, CtxDep
from ...core.utils import serialize
from ..auth.router import user_out

router = APIRouter(prefix="/users", tags=["users"])


class ProfileIn(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    designation: str | None = Field(default=None, max_length=80)


class UserAdminIn(BaseModel):
    role: Literal["admin", "reviewer", "employee"] | None = None
    is_active: bool | None = None


@router.get("")
async def list_users(ctx: AdminDep):
    users = await ctx.repo("users").find(sort=[("name", 1)])
    return {"items": serialize(users)}


@router.patch("/me")
async def update_me(body: ProfileIn, ctx: CtxDep):
    changes = body.model_dump(exclude_none=True)
    if changes:
        await ctx.repo("users").update(ctx.uid, changes)
        if "name" in changes and ctx.user.get("developer_id"):
            await ctx.repo("developer_profiles").update(ctx.user["developer_id"], {"name": changes["name"]})
    return user_out(await ctx.repo("users").get(ctx.uid))


@router.patch("/{user_id}")
async def admin_update_user(user_id: str, body: UserAdminIn, ctx: AdminDep):
    if user_id == ctx.uid and (body.role not in (None, "admin") or body.is_active is False):
        raise HTTPException(400, "You cannot demote or disable your own account")
    changes = body.model_dump(exclude_none=True)
    if not await ctx.repo("users").update(user_id, changes):
        raise HTTPException(404, "User not found")
    await ctx.audit("user.updated", "user", user_id, changes)
    return serialize(await ctx.repo("users").get(user_id))
