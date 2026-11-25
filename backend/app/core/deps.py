from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .db import OrgRepo, get_db
from .security import decode_token
from .utils import new_id, now

bearer = HTTPBearer(auto_error=False)

ROLES = ("admin", "reviewer", "employee")
REVIEW_ROLES = {"admin", "reviewer"}


@dataclass
class Ctx:
    """Request context: the authenticated user + tenant-scoped repository factory."""

    user: dict
    org_id: str

    @property
    def uid(self) -> str:
        return self.user["_id"]

    @property
    def role(self) -> str:
        return self.user["role"]

    @property
    def can_review(self) -> bool:
        return self.role in REVIEW_ROLES

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"

    def repo(self, name: str) -> OrgRepo:
        return OrgRepo(name, self.org_id)

    async def audit(self, action: str, entity: str, entity_id: str | None = None, meta: dict[str, Any] | None = None) -> None:
        await self.repo("audit_logs").insert(
            {
                "_id": new_id(),
                "actor_id": self.uid,
                "actor_name": self.user.get("name"),
                "action": action,
                "entity": entity,
                "entity_id": entity_id,
                "meta": meta or {},
                "created_at": now(),
            }
        )


async def get_ctx(creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> Ctx:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    payload = decode_token(creds.credentials)
    if not payload:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    # The token's org claim is re-validated against the stored user: tenant isolation does not rely on the token alone.
    user = await OrgRepo("users", payload["org"], get_db()).get(payload["sub"])
    if not user or not user.get("is_active", True):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found or disabled")
    return Ctx(user=user, org_id=user["organization_id"])


CtxDep = Annotated[Ctx, Depends(get_ctx)]


def require_roles(*roles: str):
    async def checker(ctx: CtxDep) -> Ctx:
        if ctx.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Requires role: {', '.join(roles)}")
        return ctx

    return checker


ReviewerDep = Annotated[Ctx, Depends(require_roles("admin", "reviewer"))]
AdminDep = Annotated[Ctx, Depends(require_roles("admin"))]
