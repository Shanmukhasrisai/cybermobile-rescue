from __future__ import annotations

from decimal import Decimal, InvalidOperation
from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from .. import auth, db
from .common import MASVS_CATEGORIES, ctx, load_assessment, require_write, templates

router = APIRouter()
SEVERITIES = ("info", "low", "med", "high", "crit")
STATUSES = ("open", "fixed", "accepted")


def _parse_cvss(raw: str) -> Decimal | None:
    raw = (raw or "").strip()
    if not raw:
        return None
    try:
        value = Decimal(raw)
    except InvalidOperation as exc:
        raise HTTPException(400, "Invalid CVSS") from exc
    if not value.is_finite() or value < 0 or value > 10:
        raise HTTPException(400, "CVSS must be a finite number from 0.0 to 10.0")
    return value


def _load_finding(finding_id: UUID, user: dict) -> dict:
    finding = db.one("SELECT * FROM findings WHERE id=%s", (finding_id,))
    if not finding:
        raise HTTPException(404, "Not found")
    load_assessment(finding["assessment_id"], user)
    return finding


@router.get("/findings", response_class=HTMLResponse)
def list_findings(request: Request) -> HTMLResponse:
    user = auth.require_user(request)
    scope = "" if user["role"] == "admin" else "WHERE p.owner_id=%s"
    params = () if user["role"] == "admin" else (user["id"],)
    rows = db.query(
        "SELECT f.*,a.title AS assessment_title,p.name AS project_name FROM findings f "
        "JOIN assessments a ON a.id=f.assessment_id JOIN projects p ON p.id=a.project_id "
        f"{scope} ORDER BY CASE f.severity WHEN 'crit' THEN 1 WHEN 'high' THEN 2 "
        "WHEN 'med' THEN 3 WHEN 'low' THEN 4 ELSE 5 END,f.updated_at DESC",
        params,
    )
    return templates.TemplateResponse(
        "findings.html",
        ctx(
            request,
            findings=rows,
            categories=MASVS_CATEGORIES,
            severities=SEVERITIES,
            statuses=STATUSES,
        ),
    )


@router.post("/assessments/{assessment_id}/findings")
def create(
    request: Request,
    assessment_id: UUID,
    title: str = Form(...),
    description: str = Form(""),
    severity: str = Form("med"),
    cvss: str = Form(""),
    cwe: str = Form(""),
    owasp: str = Form(""),
    asset: str = Form(""),
    masvs_category: str = Form(""),
    mastg_test: str = Form(""),
    remediation: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    load_assessment(assessment_id, user)
    require_write(user)
    if severity not in SEVERITIES:
        raise HTTPException(400, "Bad severity")
    if masvs_category and masvs_category not in MASVS_CATEGORIES:
        raise HTTPException(400, "Bad MASVS category")
    row = db.one(
        """
        INSERT INTO findings(assessment_id,title,description,severity,cvss,cwe,owasp,asset,
          masvs_category,mastg_test,remediation)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id
        """,
        (
            assessment_id,
            title.strip(),
            description.strip() or None,
            severity,
            _parse_cvss(cvss),
            cwe.strip() or None,
            owasp.strip() or None,
            asset.strip() or None,
            masvs_category or None,
            mastg_test.strip() or None,
            remediation.strip() or None,
        ),
    )
    assert row is not None
    auth.log_audit(user["id"], "create", "finding", str(row["id"]))
    return RedirectResponse(f"/assessments/{assessment_id}", status_code=303)


@router.post("/findings/{finding_id}/edit")
def edit(
    request: Request,
    finding_id: UUID,
    title: str = Form(...),
    description: str = Form(""),
    severity: str = Form("med"),
    cvss: str = Form(""),
    cwe: str = Form(""),
    owasp: str = Form(""),
    asset: str = Form(""),
    masvs_category: str = Form(""),
    mastg_test: str = Form(""),
    remediation: str = Form(""),
    status: str = Form("open"),
) -> RedirectResponse:
    user = auth.require_user(request)
    finding = _load_finding(finding_id, user)
    require_write(user)
    if severity not in SEVERITIES or status not in STATUSES:
        raise HTTPException(400, "Bad severity or status")
    if masvs_category and masvs_category not in MASVS_CATEGORIES:
        raise HTTPException(400, "Bad MASVS category")
    db.execute(
        """
        UPDATE findings SET title=%s,description=%s,severity=%s,cvss=%s,cwe=%s,owasp=%s,
          asset=%s,masvs_category=%s,mastg_test=%s,remediation=%s,status=%s,updated_at=now()
        WHERE id=%s
        """,
        (
            title.strip(),
            description.strip() or None,
            severity,
            _parse_cvss(cvss),
            cwe.strip() or None,
            owasp.strip() or None,
            asset.strip() or None,
            masvs_category or None,
            mastg_test.strip() or None,
            remediation.strip() or None,
            status,
            finding_id,
        ),
    )
    auth.log_audit(user["id"], "update", "finding", str(finding_id), {"status": status})
    return RedirectResponse(f"/assessments/{finding['assessment_id']}", status_code=303)


@router.post("/findings/{finding_id}/delete")
def delete(request: Request, finding_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    finding = _load_finding(finding_id, user)
    require_write(user)
    db.execute("DELETE FROM findings WHERE id=%s", (finding_id,))
    auth.log_audit(user["id"], "delete", "finding", str(finding_id))
    return RedirectResponse(f"/assessments/{finding['assessment_id']}", status_code=303)
