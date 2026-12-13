from __future__ import annotations

from typing import Any

from fastapi import HTTPException, Request
from itsdangerous import BadSignature, URLSafeTimedSerializer

from . import db
from .config import settings
from .security import hash_password, verify_password

SESSION_COOKIE = "cmpt_session"
SESSION_MAX_AGE = 60 * 60 * 12
_serializer = URLSafeTimedSerializer(settings.session_secret, salt="cmpt-session")


def sign_session(user_id: str) -> str:
    return _serializer.dumps({"uid": user_id})


def read_session(token: str | None) -> str | None:
    if not token:
        return None
    try:
        data = _serializer.loads(token, max_age=SESSION_MAX_AGE)
    except BadSignature:
        return None
    if not isinstance(data, dict) or not isinstance(data.get("uid"), str):
        return None
    return data["uid"] or None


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


def authenticate(email: str, password: str) -> dict[str, Any] | None:
    row = db.one(
        "SELECT id, email, password_hash, role FROM users WHERE email = %s",
        (email.lower().strip(),),
    )
    if not row or not verify_password(password, row["password_hash"]):
        return None
    return {"id": str(row["id"]), "email": row["email"], "role": row["role"]}


def create_user(email: str, password: str, role: str = "tester") -> str:
    if role not in {"admin", "tester", "viewer"}:
        raise ValueError("invalid role")
    row = db.one(
        "INSERT INTO users(email, password_hash, role) VALUES (%s, %s, %s) RETURNING id",
        (email.lower().strip(), hash_password(password), role),
    )
    assert row is not None
    return str(row["id"])


def log_audit(
    actor_id: str | None,
    action: str,
    entity: str,
    entity_id: str | None = None,
    meta: dict[str, Any] | None = None,
    *,
    cursor: Any = None,
) -> None:
    import json

    execute = cursor.execute if cursor is not None else db.execute
    execute(
        "INSERT INTO audit_log(actor_id, action, entity, entity_id, meta) VALUES (%s, %s, %s, %s, %s::jsonb)",
        (actor_id, action, entity, entity_id, json.dumps(meta or {})),
    )


def can_access_project(user: dict[str, Any], project: dict[str, Any] | None) -> bool:
    if not project:
        return False
    if user["role"] == "admin":
        return True
    return str(project["owner_id"]) == str(user["id"])
