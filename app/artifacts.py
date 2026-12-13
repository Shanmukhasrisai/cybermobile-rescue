"""Coordinated content-addressed storage shared by every upload and deletion path."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from uuid import uuid4

from . import auth, db
from .security import sha256_file

logger = logging.getLogger(__name__)


@contextmanager
def published_artifact(
    tmp: Path, final: Path, digest: str, assessment_id: Any = None
) -> Iterator[Any]:
    """Publish and write records under a digest lock; compensate a failed commit."""
    with db.digest_locks(
        [digest, f"assessment:{assessment_id}"] if assessment_id else [digest]
    ) as c:
        created = False
        try:
            with c.transaction(), c.cursor() as cur:
                if final.exists():
                    if sha256_file(final) != digest:
                        raise ValueError("Existing artifact failed integrity verification")
                else:
                    tmp.replace(final)
                    created = True
                yield cur
        except BaseException:
            if created:
                final.unlink(missing_ok=True)
            raise


def insert_evidence(cur: Any, values: tuple[Any, ...]) -> dict[str, Any]:
    """Reuse a same-assessment artifact without silently overwriting its metadata."""
    cur.execute(
        "INSERT INTO evidence(assessment_id,finding_id,filename,mime,size_bytes,sha256,path,"
        "uploaded_by,tags,notes) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) "
        "ON CONFLICT (assessment_id,sha256) DO NOTHING RETURNING *",
        values,
    )
    row = cur.fetchone()
    if row:
        return {**row, "new_record": True}
    cur.execute(
        "SELECT * FROM evidence WHERE assessment_id=%s AND sha256=%s FOR UPDATE",
        (values[0], values[5]),
    )
    row = cur.fetchone()
    if not row:
        raise RuntimeError("Evidence disappeared during save")
    return {**row, "new_record": False}


def delete_with_artifacts(
    sql: str,
    params: tuple[Any, ...],
    rows: list[dict[str, Any]],
    actor: str,
    entity: str,
    entity_id: str,
    *,
    assessment_ids: list[Any] | None = None,
    selector: tuple[str, tuple[Any, ...]] | None = None,
    protect_analysis: bool = False,
) -> None:
    """Quarantine unreferenced files before commit, restoring them on rollback."""
    locks = [row["sha256"] for row in rows] + [
        f"assessment:{value}" for value in (assessment_ids or [])
    ]
    with db.digest_locks(locks) as c:
        moved: list[tuple[Path, Path]] = []
        try:
            with c.transaction(), c.cursor() as cur:
                if selector:
                    cur.execute(*selector)
                    rows = list(cur.fetchall())
                if protect_analysis:
                    from fastapi import HTTPException

                    cur.execute("SELECT 1 FROM binary_analyses WHERE evidence_id=%s", params)
                    if cur.fetchone():
                        raise HTTPException(409, "Delete the associated binary analysis first")
                cur.execute(sql, params)
                for row in rows:
                    cur.execute("SELECT 1 FROM evidence WHERE sha256=%s LIMIT 1", (row["sha256"],))
                    path = Path(row["path"])
                    if not cur.fetchone() and path.exists():
                        quarantine = path.with_name(f".deleted-{uuid4().hex}")
                        path.replace(quarantine)
                        moved.append((path, quarantine))
                    if row.get("id") and entity != "evidence":
                        auth.log_audit(
                            actor,
                            "delete",
                            "evidence",
                            str(row["id"]),
                            {"sha256": row["sha256"], "parent": entity_id},
                            cursor=cur,
                        )
                auth.log_audit(actor, "delete", entity, entity_id, cursor=cur)
        except BaseException:
            for path, quarantine in reversed(moved):
                quarantine.replace(path)
            raise
        for _, quarantine in moved:
            try:
                quarantine.unlink(missing_ok=True)
            except OSError:
                logger.exception("Committed artifact quarantine cleanup failed")
