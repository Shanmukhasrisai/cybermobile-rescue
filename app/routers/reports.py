from __future__ import annotations

from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates

from .. import auth, db

router = APIRouter()
templates = Jinja2Templates(directory=str(Path(__file__).parent.parent.parent / "templates"))

SEVERITY_ORDER = {"crit": 1, "high": 2, "med": 3, "low": 4, "info": 5}


@router.get("/assessments/{assessment_id}/report", response_class=HTMLResponse)
def report(request: Request, assessment_id: UUID) -> HTMLResponse:
    user = auth.require_user(request)
    a = db.one("SELECT * FROM assessments WHERE id = %s", (assessment_id,))
    if not a:
        raise HTTPException(404, "Not found")
    p = db.one("SELECT * FROM projects WHERE id = %s", (a["project_id"],))
    if not auth.can_access_project(user, p):
        raise HTTPException(404, "Not found")
    findings = db.query("SELECT * FROM findings WHERE assessment_id = %s", (assessment_id,))
    findings.sort(key=lambda f: SEVERITY_ORDER.get(f["severity"], 9))
    counts = {s: 0 for s in SEVERITY_ORDER}
    for f in findings:
        counts[f["severity"]] = counts.get(f["severity"], 0) + 1
    return templates.TemplateResponse(
        "report.html",
        {
            "request": request,
            "user": user,
            "assessment": a,
            "project": p,
            "findings": findings,
            "counts": counts,
        },
    )
