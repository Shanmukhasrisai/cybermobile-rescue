from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse

from .. import auth, db
from .common import MASVS_CATEGORIES, load_assessment, templates

router = APIRouter()
SEVERITY_ORDER = {"crit": 1, "high": 2, "med": 3, "low": 4, "info": 5}


def _report(request: Request, assessment_id: UUID, audit_export: bool = False) -> HTMLResponse:
    user = auth.require_user(request)
    assessment, project = load_assessment(assessment_id, user)
    findings = db.query("SELECT * FROM findings WHERE assessment_id=%s", (assessment_id,))
    findings.sort(key=lambda finding: SEVERITY_ORDER.get(finding["severity"], 9))
    counts = {severity: 0 for severity in SEVERITY_ORDER}
    for finding in findings:
        counts[finding["severity"]] += 1
    test_cases = db.query("SELECT * FROM test_cases WHERE assessment_id=%s", (assessment_id,))
    coverage = []
    for category in MASVS_CATEGORIES:
        category_tests = [case for case in test_cases if case["masvs_category"] == category]
        executed = [
            case for case in category_tests if case["status"] in ("passed", "failed", "blocked")
        ]
        coverage.append(
            {
                "category": category,
                "total": len(category_tests),
                "executed": len(executed),
                "percent": round(100 * len(executed) / len(category_tests))
                if category_tests
                else 0,
            }
        )
    summary = assessment["executive_summary"]
    if not summary:
        summary = (
            f"CyberMobile Rescue assessed {project['name']} across {len(test_cases)} mapped test cases. "
            f"The assessment recorded {len(findings)} findings: {counts['crit']} critical and "
            f"{counts['high']} high severity. Remediation should prioritize exploitable critical and high findings."
        )
    scope = (
        assessment["scope"]
        or project["scope"]
        or project["description"]
        or "Authorized mobile application security assessment."
    )
    if audit_export:
        auth.log_audit(user["id"], "export", "report", str(assessment_id))
    return templates.TemplateResponse(
        "report.html",
        {
            "request": request,
            "user": user,
            "assessment": assessment,
            "project": project,
            "findings": findings,
            "counts": counts,
            "coverage": coverage,
            "summary": summary,
            "scope": scope,
            "test_cases": test_cases,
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
    return response
