from __future__ import annotations

import re
from pathlib import Path
from typing import Any
from uuid import UUID

from fastapi import HTTPException, Request
from fastapi.templating import Jinja2Templates

from .. import auth, db

TEMPLATES_DIR = Path(__file__).resolve().parent.parent.parent / "templates"
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))
MASVS_CATEGORIES = (
    "MASVS-STORAGE",
    "MASVS-CRYPTO",
    "MASVS-AUTH",
    "MASVS-NETWORK",
    "MASVS-PLATFORM",
    "MASVS-CODE",
    "MASVS-RESILIENCE",
    "MASVS-PRIVACY",
)
TEST_CASE_STATUSES = ("pending", "running", "passed", "failed", "blocked", "not_applicable")


def ctx(request: Request, **extra: object) -> dict[str, object]:
    return {"request": request, "user": auth.current_user(request), **extra}


def require_write(user: dict[str, Any]) -> None:
    if user["role"] == "viewer":
        raise HTTPException(403, "Viewers have read-only access")


def load_project(project_id: UUID, user: dict[str, Any]) -> dict[str, Any]:
    project = db.one("SELECT * FROM projects WHERE id = %s", (project_id,))
    if not auth.can_access_project(user, project):
        raise HTTPException(404, "Not found")
    assert project is not None
    return project


def load_assessment(
    assessment_id: UUID, user: dict[str, Any]
) -> tuple[dict[str, Any], dict[str, Any]]:
    assessment = db.one("SELECT * FROM assessments WHERE id = %s", (assessment_id,))
    if not assessment:
        raise HTTPException(404, "Not found")
    project = load_project(assessment["project_id"], user)
    return assessment, project


def parse_tags(raw: str, limit: int = 10) -> list[str]:
    tags = []
    for value in raw.split(","):
        tag = re.sub(r"[^a-z0-9_-]+", "-", value.strip().lower()).strip("-")[:30]
        if tag and tag not in tags:
            tags.append(tag)
    return tags[:limit]


def parse_csv(raw: str, limit: int = 30) -> list[str]:
    values = []
    for value in raw.split(","):
        item = value.strip()[:100]
        if item and item not in values:
            values.append(item)
    return values[:limit]


def validate_finding(assessment_id: UUID, finding_id: str) -> UUID | None:
    if not finding_id:
        return None
    try:
        parsed = UUID(finding_id)
    except ValueError as exc:
        raise HTTPException(400, "Invalid finding ID") from exc
    finding = db.one("SELECT assessment_id FROM findings WHERE id = %s", (parsed,))
    if not finding or finding["assessment_id"] != assessment_id:
        raise HTTPException(400, "Finding must belong to this assessment")
    return parsed


def assessment_options(user: dict[str, Any]) -> list[dict[str, Any]]:
    if user["role"] == "admin":
        return db.query(
            "SELECT a.id, a.title, p.name AS project_name FROM assessments a "
            "JOIN projects p ON p.id = a.project_id ORDER BY p.name, a.title"
        )
    return db.query(
        "SELECT a.id, a.title, p.name AS project_name FROM assessments a "
        "JOIN projects p ON p.id = a.project_id WHERE p.owner_id = %s ORDER BY p.name, a.title",
        (user["id"],),
    )
