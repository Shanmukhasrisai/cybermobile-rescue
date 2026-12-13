from __future__ import annotations

import asyncio
import json
import tempfile
from pathlib import Path
from typing import Any
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, RedirectResponse

from .. import auth, db
from ..artifacts import delete_with_artifacts, insert_evidence, published_artifact
from ..config import settings
from ..parser_runner import parse_package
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
            result = await asyncio.to_thread(parse_package, kind, tmp_path)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        with tmp_path.open("rb") as stream:
            digest, _ = sha256_stream(stream)
        final = settings.evidence_dir / digest
        try:
            with published_artifact(tmp_path, final, digest, assessment_id) as cur:
                evidence = insert_evidence(
                    cur,
                    (
                        assessment_id,
                        None,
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
                cur.execute(
                    "INSERT INTO binary_analyses(assessment_id,evidence_id,platform,original_filename,"
                    "sha256,size_bytes,package_name,app_name,version_name,min_sdk,target_sdk,debuggable,"
                    "allow_backup,permissions,exported_components,plist,entitlements,ats,url_schemes,"
                    "security_checks,binary_checks) VALUES (" + ",".join(["%s"] * 21) + ") "
                    "ON CONFLICT (assessment_id,sha256) DO NOTHING RETURNING id",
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
                analysis = cur.fetchone()
                if analysis is None:
                    cur.execute(
                        "SELECT id FROM binary_analyses WHERE assessment_id=%s AND sha256=%s",
                        (assessment_id, digest),
                    )
                    analysis = cur.fetchone()
                if analysis is None:
                    raise RuntimeError("Analysis disappeared during save")
                if evidence["new_record"]:
                    auth.log_audit(
                        user["id"],
                        "upload",
                        "evidence",
                        str(evidence["id"]),
                        {"sha256": digest, "size": size},
                        cursor=cur,
                    )
                auth.log_audit(
                    user["id"],
                    "analyze",
                    kind,
                    str(analysis["id"]),
                    {"sha256": digest, "package": result["package_name"]},
                    cursor=cur,
                )
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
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
    evidence = db.one("SELECT id,sha256,path FROM evidence WHERE id=%s", (evidence_id,))
    delete_with_artifacts(
        "DELETE FROM evidence WHERE id=%s",
        (evidence_id,),
        [evidence] if evidence else [],
        user["id"],
        kind,
        str(analysis_id),
    )
    return RedirectResponse(f"/analysis/{kind}", status_code=303)
