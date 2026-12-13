from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from .. import auth, db
from .common import (
    assessment_options,
    ctx,
    load_assessment,
    require_write,
    templates,
    validate_finding,
)

router = APIRouter()
_ASSESSMENT_FORM = Form(...)
RUN_STATUSES = ("pending", "running", "paused", "completed", "failed")
CHECK_STATUSES = ("pending", "active", "passed", "failed", "blocked")
DEFAULT_CHECKS = (
    ("Frida instrumentation", "Spawn or attach with an authorized Frida session"),
    ("SSL pinning bypass", "TrustManager / certificate-pinning hook verification"),
    ("Root detection bypass", "Instrumentation of root and emulator checks"),
    ("HTTP traffic capture", "Authorized proxy and request/response validation"),
)


def _load_run(run_id: UUID, user: dict[str, Any]) -> dict[str, Any]:
    run = db.one("SELECT * FROM dynamic_runs WHERE id=%s", (run_id,))
    if not run:
        raise HTTPException(404, "Not found")
    load_assessment(run["assessment_id"], user)
    return run


@router.get("/dynamic", response_class=HTMLResponse)
def list_runs(request: Request) -> HTMLResponse:
    user = auth.require_user(request)
    scope = "" if user["role"] == "admin" else "WHERE p.owner_id=%s"
    params = () if user["role"] == "admin" else (user["id"],)
    runs = db.query(
        "SELECT r.*, a.title AS assessment_title, p.name AS project_name, "
        "(SELECT count(*) FROM dynamic_logs l WHERE l.run_id=r.id) AS log_count "
        "FROM dynamic_runs r JOIN assessments a ON a.id=r.assessment_id "
        f"JOIN projects p ON p.id=a.project_id {scope} ORDER BY r.updated_at DESC",
        params,
    )
    return templates.TemplateResponse(
        "dynamic.html",
        ctx(request, runs=runs, assessments=assessment_options(user), selected=None),
    )


@router.post("/dynamic/create")
def create(
    request: Request,
    assessment_id: UUID = _ASSESSMENT_FORM,
    title: str = Form(...),
    device_name: str = Form(""),
    platform: str = Form("Android"),
    package_name: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    load_assessment(assessment_id, user)
    if platform not in ("Android", "iOS"):
        raise HTTPException(400, "Invalid platform")
    if not title.strip():
        raise HTTPException(400, "Run title is required")
    with db.tx() as c, c.cursor() as cur:
        cur.execute(
            "INSERT INTO dynamic_runs(assessment_id,title,device_name,platform,package_name) "
            "VALUES (%s,%s,%s,%s,%s) RETURNING id",
            (
                assessment_id,
                title.strip(),
                device_name.strip() or None,
                platform,
                package_name.strip() or None,
            ),
        )
        row = cur.fetchone()
        assert row is not None
        for index, (name, technique) in enumerate(DEFAULT_CHECKS):
            cur.execute(
                "INSERT INTO dynamic_checks(run_id,name,technique,sort_order) VALUES (%s,%s,%s,%s)",
                (row["id"], name, technique, index),
            )
        auth.log_audit(user["id"], "create", "dynamic_run", str(row["id"]), cursor=cur)
    return RedirectResponse(f"/dynamic/{row['id']}", status_code=303)


@router.get("/dynamic/{run_id}", response_class=HTMLResponse)
def detail(request: Request, run_id: UUID, page: int = Query(1, ge=1)) -> HTMLResponse:
    user = auth.require_user(request)
    run = _load_run(run_id, user)
    assessment, project = load_assessment(run["assessment_id"], user)
    checks = db.query("SELECT * FROM dynamic_checks WHERE run_id=%s ORDER BY sort_order", (run_id,))
    logs = db.query(
        "SELECT l.*, f.title AS finding_title FROM dynamic_logs l "
        "LEFT JOIN findings f ON f.id=l.finding_id WHERE l.run_id=%s ORDER BY l.created_at DESC,l.id DESC LIMIT 200 OFFSET %s",
        (run_id, (page - 1) * 200),
    )
    total_row = db.one("SELECT count(*) AS count FROM dynamic_logs WHERE run_id=%s", (run_id,))
    total_logs = total_row["count"] if total_row else 0
    findings = db.query(
        "SELECT id,title,severity FROM findings WHERE assessment_id=%s ORDER BY created_at DESC",
        (run["assessment_id"],),
    )
    return templates.TemplateResponse(
        "dynamic_detail.html",
        ctx(
            request,
            run=run,
            assessment=assessment,
            project=project,
            checks=checks,
            logs=logs,
            total_logs=total_logs,
            page=page,
            has_next=page * 200 < total_logs,
            findings=findings,
            run_statuses=RUN_STATUSES,
            check_statuses=CHECK_STATUSES,
        ),
    )


@router.post("/dynamic/{run_id}/status")
def set_status(request: Request, run_id: UUID, status: str = Form(...)) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    _load_run(run_id, user)
    if status not in RUN_STATUSES:
        raise HTTPException(400, "Invalid run status")
    with db.tx() as c, c.cursor() as cur:
        cur.execute(
            "UPDATE dynamic_runs SET status=%s,updated_at=now() WHERE id=%s", (status, run_id)
        )
        auth.log_audit(
            user["id"],
            "status",
            "dynamic_run",
            str(run_id),
            {"status": status, "operator_assertion": True},
            cursor=cur,
        )
    return RedirectResponse(f"/dynamic/{run_id}", status_code=303)


@router.post("/dynamic/checks/{check_id}")
def update_check(
    request: Request,
    check_id: UUID,
    status: str = Form(...),
    notes: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    check = db.one("SELECT * FROM dynamic_checks WHERE id=%s", (check_id,))
    if not check:
        raise HTTPException(404, "Not found")
    _load_run(check["run_id"], user)
    if status not in CHECK_STATUSES:
        raise HTTPException(400, "Invalid check status")
    with db.tx() as c, c.cursor() as cur:
        cur.execute(
            "UPDATE dynamic_checks SET status=%s,notes=%s WHERE id=%s",
            (status, notes.strip() or None, check_id),
        )
        cur.execute("UPDATE dynamic_runs SET updated_at=now() WHERE id=%s", (check["run_id"],))
        auth.log_audit(
            user["id"], "update", "dynamic_check", str(check_id), {"status": status}, cursor=cur
        )
    return RedirectResponse(f"/dynamic/{check['run_id']}", status_code=303)


@router.post("/dynamic/{run_id}/logs")
def add_log(
    request: Request,
    run_id: UUID,
    kind: str = Form("hook"),
    message: str = Form(...),
    method: str = Form(""),
    url: str = Form(""),
    status_code: int | None = Form(None),
    finding_id: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    run = _load_run(run_id, user)
    if kind not in ("hook", "http", "trace"):
        raise HTTPException(400, "Invalid log kind")
    if not message.strip():
        raise HTTPException(400, "Observation is required")
    linked_finding = validate_finding(run["assessment_id"], finding_id)
    if status_code is not None and not 100 <= status_code <= 599:
        raise HTTPException(400, "Invalid HTTP status")
    with db.tx() as c, c.cursor() as cur:
        cur.execute(
            "INSERT INTO dynamic_logs(run_id,finding_id,kind,method,url,status_code,message) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING id",
            (
                run_id,
                linked_finding,
                kind,
                method.strip().upper() or None,
                url.strip() or None,
                status_code,
                message.strip(),
            ),
        )
        row = cur.fetchone()
        assert row is not None
        cur.execute("UPDATE dynamic_runs SET updated_at=now() WHERE id=%s", (run_id,))
        auth.log_audit(
            user["id"], "create", "dynamic_log", str(row["id"]), {"kind": kind}, cursor=cur
        )
    return RedirectResponse(f"/dynamic/{run_id}", status_code=303)


@router.post("/dynamic/{run_id}/delete")
def delete(request: Request, run_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    run = _load_run(run_id, user)
    with db.tx() as c, c.cursor() as cur:
        cur.execute("DELETE FROM dynamic_runs WHERE id=%s", (run_id,))
        auth.log_audit(user["id"], "delete", "dynamic_run", str(run_id), cursor=cur)
    return RedirectResponse(f"/assessments/{run['assessment_id']}", status_code=303)
