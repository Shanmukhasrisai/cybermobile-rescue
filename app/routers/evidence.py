from __future__ import annotations

import tempfile
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import HTMLResponse, RedirectResponse, StreamingResponse
from starlette.background import BackgroundTask

from .. import auth, db
from ..artifacts import delete_with_artifacts, insert_evidence, published_artifact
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
    for row in rows:
        row["available"] = _available(row["path"])
    selected_evidence = _load_evidence(selected, user) if selected else (rows[0] if rows else None)
    activity = []
    text_preview = None
    if selected_evidence:
        selected_evidence["available"] = _available(selected_evidence["path"])
        activity = db.query(
            "SELECT action,at,meta FROM audit_log WHERE entity='evidence' AND entity_id=%s ORDER BY at DESC LIMIT 30",
            (str(selected_evidence["id"]),),
        )
        if selected_evidence["mime"].startswith("text/") or selected_evidence["mime"] in (
            "application/json",
            "application/xml",
            "text/xml",
        ):
            try:
                with Path(selected_evidence["path"]).open(
                    "r", encoding="utf-8", errors="replace"
                ) as stream:
                    text_preview = stream.read(262144)
            except OSError:
                selected_evidence["available"] = False
                text_preview = "Artifact unavailable. Restore the evidence file from backup."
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
        try:
            with published_artifact(tmp_path, final, digest, assessment_id) as cur:
                row = insert_evidence(
                    cur,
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
                auth.log_audit(
                    user["id"],
                    "upload" if row["new_record"] else "reuse",
                    "evidence",
                    str(row["id"]),
                    {"sha256": digest, "size": size, "mime": mime},
                    cursor=cur,
                )
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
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
            if captured.tzinfo is None:
                captured = captured.replace(tzinfo=UTC)
        except ValueError as exc:
            raise HTTPException(400, "Invalid capture timestamp") from exc
    with db.tx() as c, c.cursor() as cur:
        cur.execute(
            "SELECT tags,notes,captured_at FROM evidence WHERE id=%s FOR UPDATE", (evidence_id,)
        )
        before = cur.fetchone()
        if before is None:
            raise HTTPException(404, "Evidence not found")
        after = {
            "tags": parse_tags(tags),
            "notes": notes.strip() or None,
            "captured_at": captured or before["captured_at"],
        }
        cur.execute(
            "UPDATE evidence SET tags=%s,notes=%s,captured_at=%s WHERE id=%s",
            (after["tags"], after["notes"], after["captured_at"], evidence_id),
        )
        auth.log_audit(
            user["id"],
            "update",
            "evidence",
            str(evidence_id),
            {"before": _metadata_json(before), "after": _metadata_json(after)},
            cursor=cur,
        )
    return RedirectResponse(f"/evidence?selected={evidence['id']}", status_code=303)


def _available(path: str) -> bool:
    try:
        with Path(path).open("rb"):
            return True
    except OSError:
        return False


def _metadata_json(values: dict) -> dict:
    return {
        key: value.isoformat() if isinstance(value, datetime) else value
        for key, value in values.items()
    }


def _file_response(evidence: dict, user: dict, action: str) -> StreamingResponse:
    stream = None
    try:
        with db.digest_locks([evidence["sha256"]]) as c:
            try:
                stream = Path(evidence["path"]).open("rb")  # noqa: SIM115 - owned by streaming iterator
            except OSError as exc:
                raise HTTPException(404, "Artifact unavailable; restore it from backup") from exc
            with c.transaction(), c.cursor() as cur:
                cur.execute("SELECT 1 FROM evidence WHERE id=%s", (evidence["id"],))
                if not cur.fetchone():
                    raise HTTPException(404, "Evidence no longer exists")
                if action == "download":
                    digest, _ = sha256_stream(stream)
                    if digest != evidence["sha256"]:
                        raise HTTPException(409, "Artifact integrity verification failed")
                    stream.seek(0)
                auth.log_audit(
                    user["id"],
                    action,
                    "evidence",
                    str(evidence["id"]),
                    {"sha256_verified": action == "download"},
                    cursor=cur,
                )
    except OSError as exc:
        if stream is not None:
            stream.close()
        raise HTTPException(404, "Artifact unreadable; restore it from backup") from exc
    except BaseException:
        if stream is not None:
            stream.close()
        raise
    opened = stream

    def chunks():
        try:
            while chunk := opened.read(1024 * 1024):
                yield chunk
        finally:
            opened.close()

    disposition = "attachment" if action == "download" else "inline"
    return StreamingResponse(
        chunks(),
        background=BackgroundTask(opened.close),
        media_type=evidence["mime"],
        headers={
            "Content-Disposition": f"{disposition}; filename*=UTF-8''{quote(evidence['filename'])}",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/evidence/{evidence_id}/preview")
def preview(request: Request, evidence_id: UUID) -> StreamingResponse:
    user = auth.require_user(request)
    return _file_response(_load_evidence(evidence_id, user), user, "preview")


@router.get("/evidence/{evidence_id}/download")
def download(request: Request, evidence_id: UUID) -> StreamingResponse:
    user = auth.require_user(request)
    return _file_response(_load_evidence(evidence_id, user), user, "download")


@router.post("/evidence/{evidence_id}/delete")
def delete(request: Request, evidence_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    evidence = _load_evidence(evidence_id, user)
    require_write(user)
    analysis = db.one("SELECT 1 FROM binary_analyses WHERE evidence_id=%s", (evidence_id,))
    if analysis:
        raise HTTPException(409, "Delete the associated binary analysis first")
    delete_with_artifacts(
        "DELETE FROM evidence WHERE id=%s",
        (evidence_id,),
        [evidence],
        user["id"],
        "evidence",
        str(evidence_id),
        protect_analysis=True,
    )
    return RedirectResponse("/evidence", status_code=303)
