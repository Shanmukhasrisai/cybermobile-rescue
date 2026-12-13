from __future__ import annotations

from datetime import date
from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from .. import auth, db
from ..artifacts import delete_with_artifacts
from .common import MASVS_CATEGORIES, ctx, load_assessment, load_project, require_write, templates

router = APIRouter()
STATUSES = ("draft", "active", "review", "done")


def _parse_date(raw: str) -> date | None:
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError as exc:
        raise HTTPException(400, "Dates must use YYYY-MM-DD") from exc


@router.post("/projects/{project_id}/assessments")
def create_assessment(
    request: Request,
    project_id: UUID,
    title: str = Form(...),
    scope: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    load_project(project_id, user)
    row = db.one(
        "INSERT INTO assessments(project_id,title,scope) VALUES (%s,%s,%s) RETURNING id",
        (project_id, title.strip(), scope.strip() or None),
    )
    assert row is not None
    auth.log_audit(user["id"], "create", "assessment", str(row["id"]))
    return RedirectResponse(f"/assessments/{row['id']}", status_code=303)


@router.get("/assessments/{assessment_id}", response_class=HTMLResponse)
def detail(request: Request, assessment_id: UUID) -> HTMLResponse:
    user = auth.require_user(request)
    assessment, project = load_assessment(assessment_id, user)
    findings = db.query(
        "SELECT * FROM findings WHERE assessment_id=%s ORDER BY "
        "CASE severity WHEN 'crit' THEN 1 WHEN 'high' THEN 2 WHEN 'med' THEN 3 "
        "WHEN 'low' THEN 4 ELSE 5 END,created_at DESC",
        (assessment_id,),
    )
    evidence = db.query(
        "SELECT * FROM evidence WHERE assessment_id=%s ORDER BY created_at DESC", (assessment_id,)
    )
    test_cases = db.query(
        "SELECT * FROM test_cases WHERE assessment_id=%s ORDER BY updated_at DESC", (assessment_id,)
    )
    runs = db.query(
        "SELECT * FROM dynamic_runs WHERE assessment_id=%s ORDER BY updated_at DESC",
        (assessment_id,),
    )
    analyses = db.query(
        "SELECT * FROM binary_analyses WHERE assessment_id=%s ORDER BY created_at DESC",
        (assessment_id,),
    )
    return templates.TemplateResponse(
        "assessment_detail.html",
        ctx(
            request,
            assessment=assessment,
            project=project,
            findings=findings,
            evidence=evidence,
            test_cases=test_cases,
            runs=runs,
            analyses=analyses,
            statuses=STATUSES,
            categories=MASVS_CATEGORIES,
        ),
    )


@router.post("/assessments/{assessment_id}/status")
def set_status(request: Request, assessment_id: UUID, status: str = Form(...)) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    load_assessment(assessment_id, user)
    if status not in STATUSES:
        raise HTTPException(400, "Bad status")
    db.execute("UPDATE assessments SET status=%s WHERE id=%s", (status, assessment_id))
    auth.log_audit(user["id"], "status", "assessment", str(assessment_id), {"status": status})
    return RedirectResponse(f"/assessments/{assessment_id}", status_code=303)


@router.post("/assessments/{assessment_id}/details")
def update_details(
    request: Request,
    assessment_id: UUID,
    executive_summary: str = Form(""),
    scope: str = Form(""),
    started_at: str = Form(""),
    completed_at: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    load_assessment(assessment_id, user)
    require_write(user)
    start = _parse_date(started_at)
    end = _parse_date(completed_at)
    if start and end and end < start:
        raise HTTPException(400, "Completion date cannot precede the start date")
    db.execute(
        "UPDATE assessments SET executive_summary=%s,scope=%s,started_at=%s,completed_at=%s WHERE id=%s",
        (executive_summary.strip() or None, scope.strip() or None, start, end, assessment_id),
    )
    auth.log_audit(user["id"], "update", "assessment", str(assessment_id))
    return RedirectResponse(f"/assessments/{assessment_id}", status_code=303)


@router.post("/assessments/{assessment_id}/delete")
def delete(request: Request, assessment_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    assessment, _ = load_assessment(assessment_id, user)
    require_write(user)
    evidence = db.query(
        "SELECT id,sha256,path FROM evidence WHERE assessment_id=%s", (assessment_id,)
    )
    delete_with_artifacts(
        "DELETE FROM assessments WHERE id=%s",
        (assessment_id,),
        evidence,
        user["id"],
        "assessment",
        str(assessment_id),
        assessment_ids=[assessment_id],
        selector=("SELECT id,sha256,path FROM evidence WHERE assessment_id=%s", (assessment_id,)),
    )
    return RedirectResponse(f"/projects/{assessment['project_id']}", status_code=303)
