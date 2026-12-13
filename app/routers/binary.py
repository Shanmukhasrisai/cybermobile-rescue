from __future__ import annotations

import json
import tempfile
import zipfile
from pathlib import Path
from typing import Any
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, RedirectResponse
from psycopg.errors import UniqueViolation

from .. import auth, db
from ..binary_parsers import analyze_apk, analyze_ipa
from ..config import settings
from ..security import safe_filename, sha256_stream
from .common import assessment_options, ctx, load_assessment, require_write, templates

router = APIRouter()
_UPLOAD = File(...)
_ASSESSMENT_FORM = Form(...)


def _load_analysis(analysis_id: UUID, user: dict[str, Any]) -> dict[str, Any]:
    row = db.one("SELECT * FROM binary_analyses WHERE id=%s", (analysis_id,))
    if not row:
        raise HTTPException(404, "Not found")
    load_assessment(row["assessment_id"], user)
    return row


@router.get("/analysis/{kind}", response_class=HTMLResponse)
def list_analyses(request: Request, kind: str) -> HTMLResponse:
    if kind not in ("apk", "ipa"):
        raise HTTPException(404, "Not found")
    user = auth.require_user(request)
    scope = "AND p.owner_id=%s" if user["role"] != "admin" else ""
    params: tuple[Any, ...] = (kind,) if user["role"] == "admin" else (kind, user["id"])
    rows = db.query(
        "SELECT b.*, a.title AS assessment_title, p.name AS project_name FROM binary_analyses b "
        "JOIN assessments a ON a.id=b.assessment_id JOIN projects p ON p.id=a.project_id "
        f"WHERE b.platform=%s {scope} ORDER BY b.created_at DESC",
        params,
    )
    return templates.TemplateResponse(
        "binary_analysis.html",
        ctx(request, kind=kind, analyses=rows, assessments=assessment_options(user), selected=None),
    )


@router.post("/analysis/{kind}/upload")
async def upload(
    request: Request,
    kind: str,
    assessment_id: UUID = _ASSESSMENT_FORM,
    file: UploadFile = _UPLOAD,
) -> RedirectResponse:
    if kind not in ("apk", "ipa"):
        raise HTTPException(404, "Not found")
    user = auth.require_user(request)
    require_write(user)
    load_assessment(assessment_id, user)
    filename = safe_filename(file.filename or f"analysis.{kind}")
    if not filename.lower().endswith(f".{kind}"):
        raise HTTPException(415, f"Only .{kind} files are accepted")
    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, dir=str(settings.evidence_dir)) as tmp:
            tmp_path = Path(tmp.name)
            size = 0
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > settings.max_upload_bytes:
                    raise HTTPException(413, "File too large")
                tmp.write(chunk)
        try:
            result = analyze_apk(tmp_path) if kind == "apk" else analyze_ipa(tmp_path)
        except (ValueError, zipfile.BadZipFile) as exc:
            raise HTTPException(422, f"Invalid {kind.upper()} package: {exc}") from exc
        with tmp_path.open("rb") as stream:
            digest, _ = sha256_stream(stream)
        final = settings.evidence_dir / digest
        if not final.exists():
            tmp_path.rename(final)
        try:
            evidence = db.one(
                "INSERT INTO evidence(assessment_id,filename,mime,size_bytes,sha256,path,uploaded_by,tags,notes) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id",
                (
                    assessment_id,
                    filename,
                    "application/vnd.android.package-archive"
                    if kind == "apk"
                    else "application/octet-stream",
                    size,
                    digest,
                    str(final),
                    user["id"],
                    [kind, "static-analysis"],
                    f"{kind.upper()} static analysis artifact",
                ),
            )
            assert evidence is not None
            analysis = db.one(
                """
                INSERT INTO binary_analyses(
                  assessment_id,evidence_id,platform,original_filename,sha256,size_bytes,
                  package_name,app_name,version_name,min_sdk,target_sdk,debuggable,allow_backup,
                  permissions,exported_components,plist,entitlements,ats,url_schemes,security_checks,binary_checks
                ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                RETURNING id
                """,
                (
                    assessment_id,
                    evidence["id"],
                    kind,
                    filename,
                    digest,
                    size,
                    result["package_name"],
                    result["app_name"],
                    result["version_name"],
                    result["min_sdk"],
                    result["target_sdk"],
                    result["debuggable"],
                    result["allow_backup"],
                    result["permissions"],
                    json.dumps(result["exported_components"]),
                    json.dumps(result["plist"]),
                    json.dumps(result["entitlements"]),
                    json.dumps(result["ats"]),
                    result["url_schemes"],
                    json.dumps(result["security_checks"]),
                    json.dumps(result["binary_checks"]),
                ),
            )
        except UniqueViolation:
            return RedirectResponse(f"/analysis/{kind}", status_code=303)
        assert analysis is not None
        auth.log_audit(
            user["id"],
            "analyze",
            kind,
            str(analysis["id"]),
            {"sha256": digest, "package": result["package_name"]},
        )
        return RedirectResponse(f"/analysis/item/{analysis['id']}", status_code=303)
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)


@router.get("/analysis/item/{analysis_id}", response_class=HTMLResponse)
def detail(request: Request, analysis_id: UUID) -> HTMLResponse:
    user = auth.require_user(request)
    analysis = _load_analysis(analysis_id, user)
    assessment, project = load_assessment(analysis["assessment_id"], user)
    return templates.TemplateResponse(
        "binary_detail.html",
        ctx(request, analysis=analysis, assessment=assessment, project=project),
    )


@router.post("/analysis/item/{analysis_id}/delete")
def delete(request: Request, analysis_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    analysis = _load_analysis(analysis_id, user)
    kind = analysis["platform"]
    evidence_id = analysis["evidence_id"]
    db.execute("DELETE FROM binary_analyses WHERE id=%s", (analysis_id,))
    evidence = db.one("SELECT sha256,path FROM evidence WHERE id=%s", (evidence_id,))
    db.execute("DELETE FROM evidence WHERE id=%s", (evidence_id,))
    if evidence and not db.one(
        "SELECT 1 FROM evidence WHERE sha256=%s LIMIT 1", (evidence["sha256"],)
    ):
        Path(evidence["path"]).unlink(missing_ok=True)
    auth.log_audit(user["id"], "delete", kind, str(analysis_id))
    return RedirectResponse(f"/analysis/{kind}", status_code=303)
