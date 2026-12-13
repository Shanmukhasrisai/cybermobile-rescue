from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime
from decimal import Decimal
from hashlib import sha256
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app import artifacts, auth, db
from app.routers import dynamic, evidence, reports


@pytest.fixture
def fake_database(monkeypatch):
    cur = MagicMock()
    c = MagicMock()
    c.cursor.return_value.__enter__.return_value = cur

    @contextmanager
    def context(*args):
        yield c

    monkeypatch.setattr(db, "tx", context)
    monkeypatch.setattr(db, "digest_locks", context)
    monkeypatch.setattr(auth, "log_audit", MagicMock())
    return c, cur


def test_failed_publication_removes_only_new_blob(fake_database, tmp_path):
    tmp = tmp_path / "upload"
    tmp.write_bytes(b"new")
    final = tmp_path / sha256(b"new").hexdigest()
    with pytest.raises(RuntimeError), artifacts.published_artifact(tmp, final, final.name):
        raise RuntimeError("insert failed")
    assert not final.exists()


def test_failed_save_preserves_existing_shared_blob(fake_database, tmp_path):
    tmp = tmp_path / "upload"
    tmp.write_bytes(b"new")
    final = tmp_path / sha256(b"new").hexdigest()
    final.write_bytes(b"new")
    with pytest.raises(RuntimeError), artifacts.published_artifact(tmp, final, final.name):
        raise RuntimeError("audit failed")
    assert final.read_bytes() == b"new"


def test_evidence_reuse_preserves_metadata(fake_database):
    _, cur = fake_database
    cur.fetchone.side_effect = [None, {"id": uuid4(), "notes": "original"}]
    result = artifacts.insert_evidence(
        cur, (uuid4(), None, "file", "text/plain", 1, "digest", "path", uuid4(), [], None)
    )
    assert result["new_record"] is False
    assert result["notes"] == "original"
    assert "ON CONFLICT (assessment_id,sha256) DO NOTHING" in cur.execute.call_args_list[0].args[0]


def test_shared_blob_survives_deletion(fake_database, tmp_path):
    _, cur = fake_database
    cur.fetchone.return_value = {"exists": 1}
    path = tmp_path / "digest"
    path.write_bytes(b"shared")
    artifacts.delete_with_artifacts(
        "DELETE FROM evidence WHERE id=%s",
        (uuid4(),),
        [{"sha256": "digest", "path": str(path)}],
        "actor",
        "evidence",
        "id",
    )
    assert path.read_bytes() == b"shared"


def test_delete_audit_failure_restores_blob(fake_database, tmp_path, monkeypatch):
    _, cur = fake_database
    cur.fetchone.return_value = None
    path = tmp_path / "digest"
    path.write_bytes(b"restore")
    monkeypatch.setattr(auth, "log_audit", MagicMock(side_effect=RuntimeError("audit failed")))
    with pytest.raises(RuntimeError):
        artifacts.delete_with_artifacts(
            "DELETE FROM evidence WHERE id=%s",
            (uuid4(),),
            [{"sha256": "digest", "path": str(path)}],
            "actor",
            "evidence",
            "id",
        )
    assert path.read_bytes() == b"restore"
    assert list(tmp_path.iterdir()) == [path]


@pytest.mark.parametrize("action", ["preview", "download"])
def test_missing_evidence_is_404(fake_database, tmp_path, action):
    with pytest.raises(HTTPException) as err:
        evidence._file_response(
            {"id": uuid4(), "sha256": "digest", "path": str(tmp_path / "missing")},
            {"id": "actor"},
            action,
        )
    assert err.value.status_code == 404


def test_download_rejects_corrupt_content(fake_database, tmp_path):
    _, cur = fake_database
    cur.fetchone.return_value = {"exists": 1}
    path = tmp_path / "corrupt"
    path.write_bytes(b"corrupt")
    with pytest.raises(HTTPException) as err:
        evidence._file_response(
            {"id": uuid4(), "sha256": sha256(b"original").hexdigest(), "path": str(path)},
            {"id": "actor"},
            "download",
        )
    assert err.value.status_code == 409
    auth.log_audit.assert_not_called()


@pytest.mark.asyncio
async def test_download_stream_verified_and_closed(fake_database, tmp_path):
    _, cur = fake_database
    cur.fetchone.return_value = {"exists": 1}
    path = tmp_path / "valid"
    path.write_bytes(b"verified")
    response = evidence._file_response(
        {
            "id": uuid4(),
            "sha256": sha256(b"verified").hexdigest(),
            "path": str(path),
            "filename": "valid.txt",
            "mime": "text/plain",
        },
        {"id": "actor"},
        "download",
    )
    payload = b"".join([chunk async for chunk in response.body_iterator])
    assert payload == b"verified"
    assert response.headers["content-disposition"].startswith("attachment")
    assert auth.log_audit.call_args.args[4] == {"sha256_verified": True}


def test_missing_text_file_inventory_does_not_crash(monkeypatch, tmp_path):
    item = {"id": uuid4(), "mime": "text/plain", "path": str(tmp_path / "missing")}
    monkeypatch.setattr(evidence.auth, "require_user", lambda r: {"id": "actor", "role": "tester"})
    monkeypatch.setattr(evidence, "_load_evidence", lambda *a: item)
    monkeypatch.setattr(db, "query", lambda *a: [])
    monkeypatch.setattr(evidence, "assessment_options", lambda *a: [])
    monkeypatch.setattr(evidence, "ctx", lambda r, **kwargs: kwargs)
    monkeypatch.setattr(evidence.templates, "TemplateResponse", lambda name, context: context)
    response = evidence.vault(MagicMock(), item["id"])
    assert response["selected"]["available"] is False
    assert "unavailable" in response["text_preview"]


def test_metadata_audit_captures_before_after(fake_database, monkeypatch):
    _, cur = fake_database
    captured = datetime(2026, 1, 1)
    cur.fetchone.return_value = {"tags": ["old"], "notes": "before", "captured_at": captured}
    monkeypatch.setattr(auth, "require_user", lambda r: {"id": "actor", "role": "tester"})
    monkeypatch.setattr(evidence, "_load_evidence", lambda *a: {"id": "evidence"})
    evidence.update_metadata(MagicMock(), uuid4(), "new", "after", "")
    metadata = auth.log_audit.call_args.args[4]
    assert metadata["before"]["tags"] == ["old"]
    assert metadata["after"]["notes"] == "after"
    assert metadata["before"]["captured_at"] == captured.isoformat()
    assert auth.log_audit.call_args.kwargs["cursor"] is cur


@pytest.mark.parametrize(
    "status,expected,applicable",
    [
        ("blocked", 0, 1),
        ("passed", 100, 1),
        ("failed", 100, 1),
        ("pending", 0, 1),
        ("not_applicable", None, 0),
    ],
)
def test_mapped_coverage_separates_outcomes(status, expected, applicable):
    result = reports.mapped_coverage([{"masvs_category": "MASVS-STORAGE", "status": status}])[0]
    assert result["percent"] == expected
    assert result["applicable"] == applicable
    assert result["blocked"] == int(status == "blocked")
    assert result["not_applicable"] == int(status == "not_applicable")


def test_na_excluded_from_completed_denominator():
    result = reports.mapped_coverage(
        [
            {"masvs_category": "MASVS-STORAGE", "status": status}
            for status in ("passed", "not_applicable", "blocked")
        ]
    )[0]
    assert result["percent"] == 50
    assert result["total"] == 3
    assert result["completed"] == 1


def test_standalone_export_has_complete_data_and_no_shell_dependencies():
    request = Request({"type": "http", "method": "GET", "path": "/report", "headers": []})
    identifier = uuid4()
    context = {
        "request": request,
        "user": {"email": "private@example.test", "role": "tester"},
        "standalone": True,
        "report_css": "body { color: black; }",
        "summary": "Summary",
        "scope": "Scope",
        "project": {"name": "Project", "platform": "iOS", "sdks": []},
        "assessment": {"id": identifier, "title": "Assessment", "status": "draft"},
        "findings": [
            {
                "title": "Zero score finding",
                "severity": "info",
                "cvss": Decimal("0.0"),
                "status": "open",
            }
        ],
        "counts": {"crit": 0, "high": 0, "med": 0, "low": 0, "info": 1},
        "test_cases": [],
        "coverage": [],
        "evidence": [
            {"filename": "proof.txt", "sha256": "digest", "custody_id": "CUST-test", "tags": []}
        ],
        "analyses": [
            {
                "platform": "ipa",
                "original_filename": "test.ipa",
                "security_checks": [],
                "binary_checks": {},
                "entitlements": {},
                "ats": {},
            }
        ],
        "runs": [{"id": identifier, "title": "Manual run", "status": "completed"}],
        "checks": [],
        "logs": [{"run_id": identifier, "message": "Captured observation", "status_code": 200}],
    }
    html = reports.templates.TemplateResponse("report.html", context).body.decode()
    assert "0.0" in html
    assert "proof.txt" in html and "test.ipa" in html and "Captured observation" in html
    assert "<style>body { color: black; }" in html
    assert "/static/" not in html and "<script" not in html and "private@example.test" not in html
    assert "<nav" not in html and "Export HTML" not in html


def test_dynamic_creation_is_single_transaction(fake_database, monkeypatch):
    _, cur = fake_database
    cur.fetchone.return_value = {"id": uuid4()}
    monkeypatch.setattr(auth, "require_user", lambda r: {"id": "actor", "role": "tester"})
    monkeypatch.setattr(dynamic, "load_assessment", lambda *a: ({}, {}))
    dynamic.create(MagicMock(), uuid4(), "Run", "Device", "Android", "app")
    assert (
        sum("INSERT INTO dynamic_checks" in call.args[0] for call in cur.execute.call_args_list)
        == 4
    )
    assert auth.log_audit.call_args.kwargs["cursor"] is cur


def test_dynamic_check_updates_parent_activity(fake_database, monkeypatch):
    _, cur = fake_database
    run_id = uuid4()
    monkeypatch.setattr(auth, "require_user", lambda r: {"id": "actor", "role": "tester"})
    monkeypatch.setattr(db, "one", lambda *a: {"run_id": run_id})
    monkeypatch.setattr(dynamic, "_load_run", lambda *a: {})
    dynamic.update_check(MagicMock(), uuid4(), "passed", "Verified manually")
    assert any(
        "UPDATE dynamic_runs SET updated_at" in call.args[0] and call.args[1] == (run_id,)
        for call in cur.execute.call_args_list
    )


def test_dynamic_log_updates_parent_activity(fake_database, monkeypatch):
    _, cur = fake_database
    cur.fetchone.return_value = {"id": uuid4()}
    monkeypatch.setattr(auth, "require_user", lambda r: {"id": "actor", "role": "tester"})
    monkeypatch.setattr(dynamic, "_load_run", lambda *a: {"assessment_id": uuid4()})
    monkeypatch.setattr(dynamic, "validate_finding", lambda *a: None)
    dynamic.add_log(MagicMock(), uuid4(), "trace", "Observed", "", "", None, "")
    assert any(
        "UPDATE dynamic_runs SET updated_at" in call.args[0] for call in cur.execute.call_args_list
    )


def test_dynamic_total_not_limited_by_page(monkeypatch):
    monkeypatch.setattr(auth, "require_user", lambda r: {"id": "actor", "role": "tester"})
    monkeypatch.setattr(dynamic, "_load_run", lambda *a: {"assessment_id": uuid4()})
    monkeypatch.setattr(dynamic, "load_assessment", lambda *a: ({}, {}))
    monkeypatch.setattr(db, "query", lambda *a: [])
    monkeypatch.setattr(db, "one", lambda *a: {"count": 401})
    monkeypatch.setattr(dynamic, "ctx", lambda r, **kwargs: kwargs)
    monkeypatch.setattr(dynamic.templates, "TemplateResponse", lambda name, context: context)
    response = dynamic.detail(MagicMock(), uuid4(), 2)
    assert response["total_logs"] == 401
    assert response["has_next"] is True
    assert response["page"] == 2


def test_unreadable_artifact_is_unavailable(monkeypatch):
    from pathlib import Path

    monkeypatch.setattr(Path, "open", MagicMock(side_effect=PermissionError("denied")))
    assert evidence._available("unreadable") is False


def test_dashboard_executed_count_excludes_blocked(monkeypatch):
    from app import main

    queries = []
    monkeypatch.setattr(auth, "current_user", lambda r: {"id": "actor", "role": "admin"})

    def count(sql, params):
        queries.append(sql)
        return {"count": 0}

    monkeypatch.setattr(db, "one", count)
    monkeypatch.setattr(db, "query", lambda *a: [])
    monkeypatch.setattr(main, "ctx", lambda r, **kw: kw)
    monkeypatch.setattr(main.templates, "TemplateResponse", lambda name, context: context)
    main.dashboard(MagicMock())
    tests_query = next(query for query in queries if "FROM test_cases" in query)
    assert "'blocked'" not in tests_query
    assert "'passed','failed'" in tests_query


def test_delete_rechecks_analysis_under_storage_lock(fake_database, tmp_path):
    _, cur = fake_database
    cur.fetchone.return_value = {"analysis": True}
    path = tmp_path / "artifact"
    path.write_bytes(b"retained")
    with pytest.raises(HTTPException) as err:
        artifacts.delete_with_artifacts(
            "DELETE FROM evidence WHERE id=%s",
            (uuid4(),),
            [{"sha256": "digest", "path": str(path)}],
            "actor",
            "evidence",
            "id",
            protect_analysis=True,
        )
    assert err.value.status_code == 409
    assert path.exists()
    assert not any(call.args[0].startswith("DELETE") for call in cur.execute.call_args_list)
