from __future__ import annotations

import tempfile
from datetime import datetime
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from psycopg.errors import UniqueViolation

from .. import auth, db
from ..config import settings
from ..security import mime_allowed, safe_filename, sha256_stream
from .common import (
    assessment_options,
    ctx,
    load_assessment,
    parse_tags,
    require_write,
    templates,
    validate_finding,
)

router = APIRouter()
_UPLOAD_FILE = File(...)


def _load_evidence(evidence_id: UUID, user: dict) -> dict:
    evidence = db.one(
        "SELECT e.*,a.title AS assessment_title,p.name AS project_name,u.email AS uploader_email "
        "FROM evidence e JOIN assessments a ON a.id=e.assessment_id "
        "JOIN projects p ON p.id=a.project_id JOIN users u ON u.id=e.uploaded_by WHERE e.id=%s",
        (evidence_id,),
    )
    if not evidence:
        raise HTTPException(404, "Not found")
    load_assessment(evidence["assessment_id"], user)
    return evidence


@router.get("/evidence", response_class=HTMLResponse)
def vault(request: Request, selected: UUID | None = None) -> HTMLResponse:
    user = auth.require_user(request)
    scope = "" if user["role"] == "admin" else "WHERE p.owner_id=%s"
    params = () if user["role"] == "admin" else (user["id"],)
    rows = db.query(
        "SELECT e.*,a.title AS assessment_title,p.name AS project_name,u.email AS uploader_email "
        "FROM evidence e JOIN assessments a ON a.id=e.assessment_id "
        "JOIN projects p ON p.id=a.project_id JOIN users u ON u.id=e.uploaded_by "
        f"{scope} ORDER BY e.created_at DESC",
        params,
    )
    selected_evidence = _load_evidence(selected, user) if selected else (rows[0] if rows else None)
    activity = []
    text_preview = None
    if selected_evidence:
        activity = db.query(
            "SELECT action,at,meta FROM audit_log WHERE entity='evidence' AND entity_id=%s ORDER BY at DESC LIMIT 30",
            (str(selected_evidence["id"]),),
        )
        if selected_evidence["mime"].startswith("text/") or selected_evidence["mime"] in (
            "application/json",
            "application/xml",
            "text/xml",
        ):
            with Path(selected_evidence["path"]).open(
                "r", encoding="utf-8", errors="replace"
            ) as stream:
                text_preview = stream.read(262144)
    return templates.TemplateResponse(
        "evidence.html",
        ctx(
            request,
            evidence=rows,
            selected=selected_evidence,
            activity=activity,
            text_preview=text_preview,
            assessments=assessment_options(user),
        ),
    )


@router.post("/assessments/{assessment_id}/evidence")
async def upload(
    request: Request,
    assessment_id: UUID,
    file: UploadFile = _UPLOAD_FILE,
    finding_id: str = Form(""),
    tags: str = Form(""),
    notes: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    load_assessment(assessment_id, user)
    require_write(user)
    linked_finding = validate_finding(assessment_id, finding_id)
    mime = file.content_type or "application/octet-stream"
    if not mime_allowed(mime):
        raise HTTPException(415, f"MIME type not allowed: {mime}")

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
        with tmp_path.open("rb") as stream:
            digest, _ = sha256_stream(stream)
        final = settings.evidence_dir / digest
        if final.exists():
            tmp_path.unlink(missing_ok=True)
        else:
            tmp_path.rename(final)
        try:
            row = db.one(
                """
                INSERT INTO evidence(assessment_id,finding_id,filename,mime,size_bytes,sha256,path,
                  uploaded_by,tags,notes)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id
                """,
                (
                    assessment_id,
                    linked_finding,
                    safe_filename(file.filename or "upload.bin"),
                    mime,
                    size,
                    digest,
                    str(final),
                    user["id"],
                    parse_tags(tags),
                    notes.strip() or None,
                ),
            )
        except UniqueViolation:
            return RedirectResponse(f"/assessments/{assessment_id}", status_code=303)
        assert row is not None
        auth.log_audit(
            user["id"],
            "upload",
            "evidence",
            str(row["id"]),
            {"sha256": digest, "size": size, "mime": mime},
        )
        return RedirectResponse(f"/evidence?selected={row['id']}", status_code=303)
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)


@router.post("/evidence/{evidence_id}/metadata")
def update_metadata(
    request: Request,
    evidence_id: UUID,
    tags: str = Form(""),
    notes: str = Form(""),
    captured_at: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    evidence = _load_evidence(evidence_id, user)
    require_write(user)
    captured = None
    if captured_at:
        try:
            captured = datetime.fromisoformat(captured_at)
        except ValueError as exc:
            raise HTTPException(400, "Invalid capture timestamp") from exc
    db.execute(
        "UPDATE evidence SET tags=%s,notes=%s,captured_at=COALESCE(%s,captured_at) WHERE id=%s",
        (parse_tags(tags), notes.strip() or None, captured, evidence_id),
    )
    auth.log_audit(user["id"], "update", "evidence", str(evidence_id))
    return RedirectResponse(f"/evidence?selected={evidence['id']}", status_code=303)


@router.get("/evidence/{evidence_id}/preview")
def preview(request: Request, evidence_id: UUID) -> FileResponse:
    user = auth.require_user(request)
    evidence = _load_evidence(evidence_id, user)
    auth.log_audit(user["id"], "preview", "evidence", str(evidence_id))
    return FileResponse(
        evidence["path"],
        media_type=evidence["mime"],
        filename=evidence["filename"],
        content_disposition_type="inline",
    )


@router.get("/evidence/{evidence_id}/download")
def download(request: Request, evidence_id: UUID) -> FileResponse:
    user = auth.require_user(request)
    evidence = _load_evidence(evidence_id, user)
    auth.log_audit(user["id"], "download", "evidence", str(evidence_id))
    return FileResponse(
        evidence["path"], media_type=evidence["mime"], filename=evidence["filename"]
    )


@router.post("/evidence/{evidence_id}/delete")
def delete(request: Request, evidence_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    evidence = _load_evidence(evidence_id, user)
    require_write(user)
    analysis = db.one("SELECT 1 FROM binary_analyses WHERE evidence_id=%s", (evidence_id,))
    if analysis:
        raise HTTPException(409, "Delete the associated binary analysis first")
    db.execute("DELETE FROM evidence WHERE id=%s", (evidence_id,))
    if not db.one("SELECT 1 FROM evidence WHERE sha256=%s LIMIT 1", (evidence["sha256"],)):
        Path(evidence["path"]).unlink(missing_ok=True)
    auth.log_audit(user["id"], "delete", "evidence", str(evidence_id))
    return RedirectResponse("/evidence", status_code=303)
