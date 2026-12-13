from __future__ import annotations

from decimal import Decimal, InvalidOperation
from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import RedirectResponse

from .. import auth, db

router = APIRouter()

SEVERITIES = ("info", "low", "med", "high", "crit")
STATUSES = ("open", "fixed", "accepted")


def _parse_cvss(raw: str) -> Decimal | None:
    raw = (raw or "").strip()
    if not raw:
        return None
    try:
        v = Decimal(raw)
    except InvalidOperation as e:
        raise HTTPException(400, "Invalid CVSS") from e
    if not v.is_finite() or v < 0 or v > 10:
        raise HTTPException(400, "CVSS must be a finite number from 0.0 to 10.0")
    return v


def _authorize(request: Request, assessment_id: UUID) -> dict:
    user = auth.require_user(request)
    a = db.one("SELECT project_id FROM assessments WHERE id = %s", (assessment_id,))
    if not a:
        raise HTTPException(404, "Not found")
    p = db.one("SELECT * FROM projects WHERE id = %s", (a["project_id"],))
    if not auth.can_access_project(user, p):
        raise HTTPException(404, "Not found")
    return user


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
) -> RedirectResponse:
    user = _authorize(request, assessment_id)
    if user["role"] == "viewer":
        raise HTTPException(403, "Viewers cannot create")
    if severity not in SEVERITIES:
        raise HTTPException(400, "Bad severity")
    row = db.one(
        """
        INSERT INTO findings(assessment_id, title, description, severity, cvss, cwe, owasp)
        VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING id
        """,
        (
            assessment_id,
            title.strip(),
            description.strip() or None,
            severity,
            _parse_cvss(cvss),
            cwe.strip() or None,
            owasp.strip() or None,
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
    status: str = Form("open"),
) -> RedirectResponse:
    f = db.one("SELECT assessment_id FROM findings WHERE id = %s", (finding_id,))
    if not f:
        raise HTTPException(404, "Not found")
    user = _authorize(request, f["assessment_id"])
    if user["role"] == "viewer":
        raise HTTPException(403, "Forbidden")
    if severity not in SEVERITIES or status not in STATUSES:
        raise HTTPException(400, "Bad enum")
    db.execute(
        """
        UPDATE findings SET title=%s, description=%s, severity=%s,
          cvss=%s, cwe=%s, owasp=%s, status=%s WHERE id=%s
        """,
        (
            title.strip(),
            description.strip() or None,
            severity,
            _parse_cvss(cvss),
            cwe.strip() or None,
            owasp.strip() or None,
            status,
            finding_id,
        ),
    )
    auth.log_audit(user["id"], "update", "finding", str(finding_id))
    return RedirectResponse(f"/assessments/{f['assessment_id']}", status_code=303)


@router.post("/findings/{finding_id}/delete")
def delete(request: Request, finding_id: UUID) -> RedirectResponse:
    f = db.one("SELECT assessment_id FROM findings WHERE id = %s", (finding_id,))
    if not f:
        raise HTTPException(404, "Not found")
    user = _authorize(request, f["assessment_id"])
    if user["role"] == "viewer":
        raise HTTPException(403, "Forbidden")
    db.execute("DELETE FROM findings WHERE id = %s", (finding_id,))
    auth.log_audit(user["id"], "delete", "finding", str(finding_id))
    return RedirectResponse(f"/assessments/{f['assessment_id']}", status_code=303)
