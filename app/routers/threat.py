from __future__ import annotations

import json
from typing import Any
from urllib.error import URLError
from urllib.parse import urlparse
from uuid import UUID, uuid4

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from .. import auth, db
from ..services.threat_feeds import fetch_public_advisories
from .common import ctx, load_assessment, load_project, require_write, templates

router = APIRouter()
_PROJECT_FORM = Form(...)
_FINDING_FORM = Form(...)
SEVERITIES = ("info", "low", "med", "high", "crit")


def _load_advisory(advisory_id: UUID, user: dict[str, Any]) -> dict[str, Any]:
    advisory = db.one("SELECT * FROM threat_advisories WHERE id=%s", (advisory_id,))
    if not advisory or (
        advisory["created_by"] is not None
        and user["role"] != "admin"
        and advisory["created_by"] != user["id"]
    ):
        raise HTTPException(404, "Not found")
    return advisory


def _project_options(user: dict[str, Any]) -> list[dict[str, Any]]:
    if user["role"] == "admin":
        return db.query("SELECT id,name,sdks FROM projects ORDER BY name")
    return db.query(
        "SELECT id,name,sdks FROM projects WHERE owner_id=%s ORDER BY name", (user["id"],)
    )


def _finding_options(user: dict[str, Any]) -> list[dict[str, Any]]:
    scope = "" if user["role"] == "admin" else "WHERE p.owner_id=%s"
    params = () if user["role"] == "admin" else (user["id"],)
    return db.query(
        "SELECT f.id,f.title,a.id AS assessment_id FROM findings f "
        "JOIN assessments a ON a.id=f.assessment_id JOIN projects p ON p.id=a.project_id "
        f"{scope} ORDER BY f.created_at DESC LIMIT 200",
        params,
    )


@router.get("/threat-intel", response_class=HTMLResponse)
def list_advisories(request: Request) -> HTMLResponse:
    user = auth.require_user(request)
    if user["role"] == "admin":
        advisories = db.query(
            "SELECT * FROM threat_advisories ORDER BY published_at DESC NULLS LAST"
        )
    else:
        advisories = db.query(
            "SELECT * FROM threat_advisories WHERE created_by IS NULL OR created_by=%s "
            "ORDER BY published_at DESC NULLS LAST",
            (user["id"],),
        )
    project_links = db.query(
        "SELECT l.*, p.name AS project_name, a.external_id FROM threat_project_links l "
        "JOIN projects p ON p.id=l.project_id JOIN threat_advisories a ON a.id=l.advisory_id "
        "WHERE p.owner_id=%s OR %s='admin' ORDER BY l.created_at DESC",
        (user["id"], user["role"]),
    )
    finding_links = db.query(
        "SELECT l.*, f.title AS finding_title, a.external_id FROM threat_finding_links l "
        "JOIN findings f ON f.id=l.finding_id JOIN threat_advisories a ON a.id=l.advisory_id "
        "JOIN assessments s ON s.id=f.assessment_id JOIN projects p ON p.id=s.project_id "
        "WHERE p.owner_id=%s OR %s='admin' ORDER BY l.created_at DESC",
        (user["id"], user["role"]),
    )
    return templates.TemplateResponse(
        "threat_intel.html",
        ctx(
            request,
            advisories=advisories,
            projects=_project_options(user),
            findings=_finding_options(user),
            project_links=project_links,
            finding_links=finding_links,
        ),
    )


@router.post("/threat-intel/advisories")
def create_manual(
    request: Request,
    title: str = Form(...),
    description: str = Form(""),
    severity: str = Form("med"),
    platform: str = Form("all"),
    url: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    if severity not in SEVERITIES or platform not in ("all", "android", "ios"):
        raise HTTPException(400, "Invalid severity or platform")
    if not title.strip():
        raise HTTPException(400, "Title is required")
    reference = url.strip()
    if reference and (urlparse(reference).scheme != "https" or not urlparse(reference).netloc):
        raise HTTPException(400, "Advisory references must use HTTPS")
    external_id = f"CMPT-{uuid4().hex[:12].upper()}"
    row = db.one(
        "INSERT INTO threat_advisories(external_id,source,title,description,severity,platform,url,created_by) "
        "VALUES (%s,'manual',%s,%s,%s,%s,%s,%s) RETURNING id",
        (
            external_id,
            title.strip(),
            description.strip() or None,
            severity,
            platform,
            reference or None,
            user["id"],
        ),
    )
    assert row is not None
    auth.log_audit(user["id"], "create", "threat_advisory", str(row["id"]))
    return RedirectResponse("/threat-intel", status_code=303)


@router.post("/threat-intel/refresh")
def refresh(request: Request) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    try:
        advisories = fetch_public_advisories()
    except (URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise HTTPException(
            502, "Public threat feeds are unavailable; manual advisories remain available"
        ) from exc
    for advisory in advisories:
        db.execute(
            """
            INSERT INTO threat_advisories(external_id,source,title,description,severity,platform,url,published_at)
            VALUES (%(external_id)s,%(source)s,%(title)s,%(description)s,%(severity)s,%(platform)s,%(url)s,%(published_at)s)
            ON CONFLICT (external_id,source) DO UPDATE SET title=EXCLUDED.title,
              description=EXCLUDED.description,severity=EXCLUDED.severity,platform=EXCLUDED.platform,
              url=EXCLUDED.url,published_at=EXCLUDED.published_at
            """,
            advisory,
        )
    auth.log_audit(user["id"], "refresh", "threat_intel", meta={"count": len(advisories)})
    return RedirectResponse("/threat-intel", status_code=303)


@router.post("/threat-intel/{advisory_id}/project-link")
def link_project(
    request: Request,
    advisory_id: UUID,
    project_id: UUID = _PROJECT_FORM,
    sdk_name: str = Form(...),
) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    _load_advisory(advisory_id, user)
    project = load_project(project_id, user)
    if sdk_name not in project["sdks"]:
        raise HTTPException(400, "SDK must be registered on the project")
    db.execute(
        "INSERT INTO threat_project_links(advisory_id,project_id,sdk_name) VALUES (%s,%s,%s) "
        "ON CONFLICT DO NOTHING",
        (advisory_id, project_id, sdk_name),
    )
    auth.log_audit(
        user["id"],
        "link",
        "threat_project",
        str(advisory_id),
        {"project_id": str(project_id), "sdk": sdk_name},
    )
    return RedirectResponse("/threat-intel", status_code=303)


@router.post("/threat-intel/{advisory_id}/finding-link")
def link_finding(
    request: Request,
    advisory_id: UUID,
    finding_id: UUID = _FINDING_FORM,
) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    _load_advisory(advisory_id, user)
    finding = db.one("SELECT assessment_id FROM findings WHERE id=%s", (finding_id,))
    if not finding:
        raise HTTPException(404, "Not found")
    load_assessment(finding["assessment_id"], user)
    db.execute(
        "INSERT INTO threat_finding_links(advisory_id,finding_id) VALUES (%s,%s) ON CONFLICT DO NOTHING",
        (advisory_id, finding_id),
    )
    auth.log_audit(
        user["id"], "link", "threat_finding", str(advisory_id), {"finding_id": str(finding_id)}
    )
    return RedirectResponse("/threat-intel", status_code=303)


@router.post("/threat-intel/{advisory_id}/delete")
def delete_manual(request: Request, advisory_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    advisory = _load_advisory(advisory_id, user)
    if advisory["source"] != "manual":
        raise HTTPException(403, "Feed-managed advisories cannot be deleted")
    db.execute("DELETE FROM threat_advisories WHERE id=%s", (advisory_id,))
    auth.log_audit(user["id"], "delete", "threat_advisory", str(advisory_id))
    return RedirectResponse("/threat-intel", status_code=303)
