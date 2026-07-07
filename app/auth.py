from __future__ import annotations

from collections.abc import Callable, Iterable
from functools import wraps
from typing import Any

from fastapi import HTTPException, Request
from fastapi.responses import RedirectResponse
from itsdangerous import BadSignature, URLSafeSerializer

from . import db
from .config import settings
from .security import hash_password, verify_password

SESSION_COOKIE = "cmpt_session"
_serializer = URLSafeSerializer(settings.session_secret, salt="cmpt-session")


def sign_session(user_id: str) -> str:
    return _serializer.dumps({"uid": user_id})


def read_session(token: str | None) -> str | None:
    if not token:
        return None
    try:
        data = _serializer.loads(token)
        return str(data.get("uid")) or None
    except BadSignature:
        return None


def current_user(request: Request) -> dict[str, Any] | None:
    uid = read_session(request.cookies.get(SESSION_COOKIE))
    if not uid:
        return None
    return db.one("SELECT id, email, role FROM users WHERE id = %s", (uid,))


def require_user(request: Request) -> dict[str, Any]:
    user = current_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user


def require_role(*roles: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    role_set = set(roles)

    def deco(fn: Callable[..., Any]) -> Callable[..., Any]:
        @wraps(fn)
        async def wrapper(request: Request, *args: Any, **kwargs: Any) -> Any:
            user = current_user(request)
            if not user:
                return RedirectResponse("/login", status_code=303)
            if role_set and user["role"] not in role_set:
                raise HTTPException(status_code=403, detail="Forbidden")
            request.state.user = user
            return await _maybe_await(fn(request, *args, **kwargs))

        return wrapper

    return deco


async def _maybe_await(v: Any) -> Any:
    if hasattr(v, "__await__"):
        return await v  # type: ignore[no-any-return]
    return v


def authenticate(email: str, password: str) -> dict[str, Any] | None:
    row = db.one(
        "SELECT id, email, password_hash, role FROM users WHERE email = %s",
        (email.lower().strip(),),
    )
    if not row or not verify_password(password, row["password_hash"]):
        return None
    return {"id": row["id"], "email": row["email"], "role": row["role"]}


def create_user(email: str, password: str, role: str = "tester") -> str:
    if role not in {"admin", "tester", "viewer"}:
        raise ValueError("invalid role")
    row = db.one(
        "INSERT INTO users(email, password_hash, role) VALUES (%s, %s, %s) RETURNING id",
        (email.lower().strip(), hash_password(password), role),
    )
    assert row is not None
    return str(row["id"])


def log_audit(actor_id: str | None, action: str, entity: str, entity_id: str | None = None, meta: dict[str, Any] | None = None) -> None:
    import json

    db.execute(
        "INSERT INTO audit_log(actor_id, action, entity, entity_id, meta) VALUES (%s, %s, %s, %s, %s::jsonb)",
        (actor_id, action, entity, entity_id, json.dumps(meta or {})),
    )


def can_access_project(user: dict[str, Any], project: dict[str, Any] | None) -> bool:
    if not project:
        return False
    if user["role"] == "admin":
        return True
    return str(project["owner_id"]) == str(user["id"])


def _unused(_: Iterable[Any]) -> None:  # keep mypy happy for future extension points
    return None
