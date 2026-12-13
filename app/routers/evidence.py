from __future__ import annotations

import tempfile
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, RedirectResponse
from psycopg.errors import UniqueViolation

from .. import auth, db
from ..config import settings
from ..security import mime_allowed, safe_filename, sha256_stream

router = APIRouter()

_UPLOAD_FILE = File(...)
_FINDING_FORM = Form("")


def _authorize(request: Request, assessment_id: UUID) -> dict:
    user = auth.require_user(request)
    a = db.one("SELECT project_id FROM assessments WHERE id = %s", (assessment_id,))
    if not a:
        raise HTTPException(404, "Not found")
    p = db.one("SELECT * FROM projects WHERE id = %s", (a["project_id"],))
    if not auth.can_access_project(user, p):
        raise HTTPException(404, "Not found")
    return user


def _validate_finding(assessment_id: UUID, finding_id: str) -> None:
    if not finding_id:
        return
    try:
        parsed_id = UUID(finding_id)
    except ValueError as exc:
        raise HTTPException(400, "Invalid finding ID") from exc
    finding = db.one("SELECT assessment_id FROM findings WHERE id = %s", (parsed_id,))
    if not finding or str(finding["assessment_id"]) != str(assessment_id):
        raise HTTPException(400, "Finding must belong to this assessment")


@router.post("/assessments/{assessment_id}/evidence")
async def upload(
    request: Request,
    assessment_id: UUID,
    file: UploadFile = _UPLOAD_FILE,
    finding_id: str = _FINDING_FORM,
) -> RedirectResponse:
    user = _authorize(request, assessment_id)
    if user["role"] == "viewer":
        raise HTTPException(403, "Viewers cannot upload")
    _validate_finding(assessment_id, finding_id)

    mime = file.content_type or "application/octet-stream"
    if not mime_allowed(mime):
        raise HTTPException(415, f"MIME type not allowed: {mime}")

    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, dir=str(settings.evidence_dir)) as tmp:
            tmp_path = Path(tmp.name)
            size = 0
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > settings.max_upload_bytes:
                    raise HTTPException(413, "File too large")
                tmp.write(chunk)

        with tmp_path.open("rb") as fp:
            digest, _ = sha256_stream(fp)

        final = settings.evidence_dir / digest
        if final.exists():
            tmp_path.unlink(missing_ok=True)
        else:
            tmp_path.rename(final)

        try:
            row = db.one(
                """
                INSERT INTO evidence(assessment_id, finding_id, filename, mime,
                  size_bytes, sha256, path, uploaded_by)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id
                """,
                (
                    assessment_id,
                    finding_id or None,
                    safe_filename(file.filename or "upload.bin"),
                    mime,
                    size,
                    digest,
                    str(final),
                    user["id"],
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
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)

    return RedirectResponse(f"/assessments/{assessment_id}", status_code=303)


@router.get("/evidence/{evidence_id}/download")
def download(request: Request, evidence_id: UUID) -> FileResponse:
    e = db.one("SELECT * FROM evidence WHERE id = %s", (evidence_id,))
    if not e:
        raise HTTPException(404, "Not found")
    user = _authorize(request, e["assessment_id"])
    auth.log_audit(user["id"], "download", "evidence", str(evidence_id))
    return FileResponse(e["path"], media_type=e["mime"], filename=e["filename"])


@router.post("/evidence/{evidence_id}/delete")
def delete(request: Request, evidence_id: UUID) -> RedirectResponse:
    e = db.one("SELECT * FROM evidence WHERE id = %s", (evidence_id,))
    if not e:
        raise HTTPException(404, "Not found")
    user = _authorize(request, e["assessment_id"])
    if user["role"] == "viewer":
        raise HTTPException(403, "Forbidden")
    db.execute("DELETE FROM evidence WHERE id = %s", (evidence_id,))
    # Only remove the file if no other row references the same hash.
    others = db.one("SELECT 1 FROM evidence WHERE sha256 = %s LIMIT 1", (e["sha256"],))
    if not others:
        Path(e["path"]).unlink(missing_ok=True)
    auth.log_audit(user["id"], "delete", "evidence", str(evidence_id))
    return RedirectResponse(f"/assessments/{e['assessment_id']}", status_code=303)
