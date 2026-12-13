from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Form, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from . import auth, db
from .routers import (
    assessments,
    binary,
    dynamic,
    evidence,
    findings,
    projects,
    reports,
    test_cases,
    threat,
)
from .routers.common import ctx, templates

BASE = Path(__file__).parent.parent


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    yield
    db.close_pool()


app = FastAPI(title="CyberMobile Rescue", docs_url=None, redoc_url=None, lifespan=lifespan)
app.mount("/static", StaticFiles(directory=str(BASE / "static")), name="static")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/", response_class=HTMLResponse)
def dashboard(request: Request) -> HTMLResponse:
    user = auth.current_user(request)
    if not user:
        return RedirectResponse("/login", status_code=303)  # type: ignore[return-value]
    admin = user["role"] == "admin"
    scope = "" if admin else "WHERE p.owner_id=%s"
    params = () if admin else (user["id"],)
    condition = "AND" if scope else "WHERE"
    projects_count = db.one(f"SELECT count(*) AS count FROM projects p {scope}", params)
    open_count = db.one(
        "SELECT count(*) AS count FROM findings f JOIN assessments a ON a.id=f.assessment_id "
        f"JOIN projects p ON p.id=a.project_id {scope} {condition} f.status='open'",
        params,
    )
    critical_count = db.one(
        "SELECT count(*) AS count FROM findings f JOIN assessments a ON a.id=f.assessment_id "
        f"JOIN projects p ON p.id=a.project_id {scope} {condition} f.status='open' "
        "AND f.severity IN ('crit','high')",
        params,
    )
    tests_count = db.one(
        "SELECT count(*) AS count FROM test_cases t JOIN assessments a ON a.id=t.assessment_id "
        f"JOIN projects p ON p.id=a.project_id {scope} {condition} "
        "t.status IN ('passed','failed','blocked')",
        params,
    )
    counts = {
        "projects": projects_count["count"] if projects_count else 0,
        "open_findings": open_count["count"] if open_count else 0,
        "critical_high": critical_count["count"] if critical_count else 0,
        "tests_run": tests_count["count"] if tests_count else 0,
    }
    severity_rows = db.query(
        "SELECT f.severity,count(*) AS count FROM findings f JOIN assessments a ON a.id=f.assessment_id "
        f"JOIN projects p ON p.id=a.project_id {scope} GROUP BY f.severity",
        params,
    )
    severity_counts = {key: 0 for key in ("crit", "high", "med", "low", "info")}
    for row in severity_rows:
        severity_counts[row["severity"]] = row["count"]
    total_findings = sum(severity_counts.values())
    top_findings = db.query(
        "SELECT f.id,f.title,f.severity,f.status,f.cvss,p.name AS project_name,a.id AS assessment_id "
        "FROM findings f JOIN assessments a ON a.id=f.assessment_id JOIN projects p ON p.id=a.project_id "
        f"{scope} ORDER BY CASE f.severity WHEN 'crit' THEN 1 WHEN 'high' THEN 2 WHEN 'med' THEN 3 "
        "WHEN 'low' THEN 4 ELSE 5 END,f.created_at DESC LIMIT 6",
        params,
    )
    if admin:
        recent = db.query(
            "SELECT action,entity,entity_id,at FROM audit_log ORDER BY at DESC LIMIT 12"
        )
    else:
        recent = db.query(
            "SELECT action,entity,entity_id,at FROM audit_log WHERE actor_id=%s ORDER BY at DESC LIMIT 12",
            (user["id"],),
        )
    return templates.TemplateResponse(
        "dashboard.html",
        ctx(
            request,
            counts=counts or {},
            recent=recent,
            severity_counts=severity_counts,
            total_findings=total_findings,
            top_findings=top_findings,
        ),
    )


@app.get("/login", response_class=HTMLResponse)
def login_form(request: Request) -> HTMLResponse:
    return templates.TemplateResponse("login.html", ctx(request, error=None))


@app.post("/login", response_class=HTMLResponse)
def login_submit(
    request: Request, email: str = Form(...), password: str = Form(...)
) -> HTMLResponse:
    user = auth.authenticate(email, password)
    if not user:
        return templates.TemplateResponse(
            "login.html", ctx(request, error="Invalid credentials"), status_code=401
        )
    response = RedirectResponse("/", status_code=303)
    response.set_cookie(
        auth.SESSION_COOKIE,
        auth.sign_session(user["id"]),
        httponly=True,
        samesite="lax",
        max_age=auth.SESSION_MAX_AGE,
    )
    auth.log_audit(user["id"], "login", "user", user["id"])
    return response  # type: ignore[return-value]


@app.post("/logout")
def logout(request: Request) -> RedirectResponse:
    user = auth.current_user(request)
    if user:
        auth.log_audit(user["id"], "logout", "user", user["id"])
    response = RedirectResponse("/login", status_code=303)
    response.delete_cookie(auth.SESSION_COOKIE)
    return response


app.include_router(projects.router)
app.include_router(assessments.router)
app.include_router(findings.router)
app.include_router(test_cases.router)
app.include_router(evidence.router)
app.include_router(binary.router)
app.include_router(dynamic.router)
app.include_router(threat.router)
app.include_router(reports.router)
