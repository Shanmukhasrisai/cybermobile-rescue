from __future__ import annotations

from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse

from .. import auth, db
from .common import MASVS_CATEGORIES, load_assessment, templates

router = APIRouter()
SEVERITY_ORDER = {"crit": 1, "high": 2, "med": 3, "low": 4, "info": 5}


def mapped_coverage(test_cases: list[dict]) -> list[dict]:
    rows = []
    for category in MASVS_CATEGORIES:
        cases = [case for case in test_cases if case["masvs_category"] == category]
        completed = sum(case["status"] in ("passed", "failed") for case in cases)
        blocked = sum(case["status"] == "blocked" for case in cases)
        na = sum(case["status"] == "not_applicable" for case in cases)
        applicable = len(cases) - na
        rows.append(
            {
                "category": category,
                "total": len(cases),
                "applicable": applicable,
                "completed": completed,
                "blocked": blocked,
                "not_applicable": na,
                "pending": applicable - completed - blocked,
                "percent": round(100 * completed / applicable) if applicable else None,
            }
        )
    return rows


def _report(request: Request, assessment_id: UUID, audit_export: bool = False) -> HTMLResponse:
    user = auth.require_user(request)
    assessment, project = load_assessment(assessment_id, user)
    # A consistent snapshot prevents counts and supporting observations drifting during export.
    with db.tx() as c, c.cursor() as cur:
        cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        cur.execute("SELECT * FROM assessments WHERE id=%s", (assessment_id,))
        snapshot_assessment = cur.fetchone()
        if snapshot_assessment is None:
            raise HTTPException(404, "Assessment no longer exists")
        assessment = snapshot_assessment
        cur.execute("SELECT * FROM projects WHERE id=%s", (project["id"],))
        snapshot_project = cur.fetchone()
        if not auth.can_access_project(user, snapshot_project):
            raise HTTPException(404, "Assessment no longer accessible")
        assert snapshot_project is not None
        project = snapshot_project
        data = {}
        for name in ("findings", "test_cases", "evidence", "binary_analyses", "dynamic_runs"):
            cur.execute(
                f"SELECT * FROM {name} WHERE assessment_id=%s ORDER BY created_at,id",
                (assessment_id,),
            )
            data[name] = list(cur.fetchall())
        cur.execute(
            "SELECT l.*,r.title AS run_title FROM dynamic_logs l JOIN dynamic_runs r ON r.id=l.run_id "
            "WHERE r.assessment_id=%s ORDER BY l.created_at,l.id",
            (assessment_id,),
        )
        logs = list(cur.fetchall())
        cur.execute(
            "SELECT ch.*,r.title AS run_title FROM dynamic_checks ch JOIN dynamic_runs r ON r.id=ch.run_id "
            "WHERE r.assessment_id=%s ORDER BY r.created_at,ch.sort_order",
            (assessment_id,),
        )
        checks = list(cur.fetchall())
        if audit_export:
            auth.log_audit(user["id"], "export", "report", str(assessment_id), cursor=cur)
    findings = sorted(data["findings"], key=lambda f: SEVERITY_ORDER.get(f["severity"], 9))
    counts = {severity: 0 for severity in SEVERITY_ORDER}
    for finding in findings:
        counts[finding["severity"]] += 1
    test_cases = data["test_cases"]
    completed = sum(case["status"] in ("passed", "failed") for case in test_cases)
    summary = assessment["executive_summary"] or (
        f"CyberMobile Rescue recorded {len(test_cases)} mapped test cases for {project['name']}, "
        f"of which {completed} are completed. The assessment recorded {len(findings)} historical findings: "
        f"{counts['crit']} critical and {counts['high']} high severity. Review finding status before prioritizing remediation."
    )
    scope = (
        assessment["scope"]
        or project["scope"]
        or project["description"]
        or "Authorized mobile application security assessment."
    )
    return templates.TemplateResponse(
        "report.html",
        {
            "request": request,
            "user": user,
            "assessment": assessment,
            "project": project,
            "findings": findings,
            "counts": counts,
            "coverage": mapped_coverage(test_cases),
            "summary": summary,
            "scope": scope,
            "test_cases": test_cases,
            "evidence": data["evidence"],
            "analyses": data["binary_analyses"],
            "runs": data["dynamic_runs"],
            "logs": logs,
            "checks": checks,
            "standalone": audit_export,
            "report_css": (Path(__file__).resolve().parents[2] / "static" / "app.css").read_text()
            if audit_export
            else "",
        },
    )


@router.get("/assessments/{assessment_id}/report", response_class=HTMLResponse)
def report(request: Request, assessment_id: UUID) -> HTMLResponse:
    return _report(request, assessment_id)


@router.get("/assessments/{assessment_id}/report.html", response_class=HTMLResponse)
def export_report(request: Request, assessment_id: UUID) -> HTMLResponse:
    response = _report(request, assessment_id, audit_export=True)
    response.headers["Content-Disposition"] = (
        f'attachment; filename="cmpt-report-{assessment_id}.html"'
    )
    response.headers["Cache-Control"] = "private, no-store"
    return response
