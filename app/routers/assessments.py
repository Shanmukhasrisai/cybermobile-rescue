from __future__ import annotations

from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates

from .. import auth, db

router = APIRouter()
templates = Jinja2Templates(directory=str(Path(__file__).parent.parent.parent / "templates"))

STATUSES = ("draft", "active", "review", "done")


def _ctx(request: Request, **extra: object) -> dict[str, object]:
    return {"request": request, "user": auth.current_user(request), **extra}


def _load_assessment(assessment_id: UUID, user: dict) -> tuple[dict, dict]:
    a = db.one("SELECT * FROM assessments WHERE id = %s", (assessment_id,))
    if not a:
        raise HTTPException(404, "Not found")
    p = db.one("SELECT * FROM projects WHERE id = %s", (a["project_id"],))
    if not auth.can_access_project(user, p):
        raise HTTPException(404, "Not found")
    return a, p  # type: ignore[return-value]


@router.post("/projects/{project_id}/assessments")
def create_assessment(
    request: Request, project_id: UUID, title: str = Form(...)
) -> RedirectResponse:
    user = auth.require_user(request)
    if user["role"] == "viewer":
        raise HTTPException(403, "Viewers cannot create")
    project = db.one("SELECT * FROM projects WHERE id = %s", (project_id,))
    if not auth.can_access_project(user, project):
        raise HTTPException(404, "Not found")
    row = db.one(
        "INSERT INTO assessments(project_id, title) VALUES (%s, %s) RETURNING id",
        (project_id, title.strip()),
    )
    assert row is not None
    auth.log_audit(user["id"], "create", "assessment", str(row["id"]))
    return RedirectResponse(f"/assessments/{row['id']}", status_code=303)


@router.get("/assessments/{assessment_id}", response_class=HTMLResponse)
def detail(request: Request, assessment_id: UUID) -> HTMLResponse:
    user = auth.require_user(request)
    a, p = _load_assessment(assessment_id, user)
    findings = db.query(
        "SELECT * FROM findings WHERE assessment_id = %s ORDER BY "
        "CASE severity WHEN 'crit' THEN 1 WHEN 'high' THEN 2 WHEN 'med' THEN 3 "
        "WHEN 'low' THEN 4 ELSE 5 END, created_at DESC",
        (assessment_id,),
    )
    evidence = db.query(
        "SELECT * FROM evidence WHERE assessment_id = %s ORDER BY created_at DESC",
        (assessment_id,),
    )
    return templates.TemplateResponse(
        "assessment_detail.html",
        _ctx(
            request,
            assessment=a,
            project=p,
            findings=findings,
            evidence=evidence,
            statuses=STATUSES,
        ),
    )


@router.post("/assessments/{assessment_id}/status")
def set_status(request: Request, assessment_id: UUID, status: str = Form(...)) -> RedirectResponse:
    user = auth.require_user(request)
    if user["role"] == "viewer":
        raise HTTPException(403, "Viewers cannot change assessment status")
    _load_assessment(assessment_id, user)
    if status not in STATUSES:
        raise HTTPException(400, "Bad status")
    db.execute("UPDATE assessments SET status = %s WHERE id = %s", (status, assessment_id))
    auth.log_audit(user["id"], "status", "assessment", str(assessment_id), {"status": status})
    return RedirectResponse(f"/assessments/{assessment_id}", status_code=303)


@router.post("/assessments/{assessment_id}/delete")
def delete(request: Request, assessment_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    a, _ = _load_assessment(assessment_id, user)
    if user["role"] == "viewer":
        raise HTTPException(403, "Forbidden")
    db.execute("DELETE FROM assessments WHERE id = %s", (assessment_id,))
    auth.log_audit(user["id"], "delete", "assessment", str(assessment_id))
    return RedirectResponse(f"/projects/{a['project_id']}", status_code=303)
