"""Real PostgreSQL regressions; run with CMPT_TEST_DATABASE=1 on an isolated test database."""

from __future__ import annotations

import io
import os
import plistlib
import threading
import zipfile
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import auth, db
from app.config import settings
from app.main import app

pytestmark = pytest.mark.skipif(
    os.getenv("CMPT_TEST_DATABASE") != "1", reason="Requires isolated PostgreSQL test database"
)


@pytest.fixture(scope="module", autouse=True)
def close_test_pool():
    yield
    db.close_pool()


@pytest.fixture
def engagement():
    client = TestClient(app)
    identifier = auth.create_user(f"flow-{uuid4().hex}@example.test", "fixture-password", "tester")
    client.cookies.set(auth.SESSION_COOKIE, auth.sign_session(identifier))
    project = client.post(
        "/projects", data={"name": "Flow regression", "platform": "iOS"}, follow_redirects=False
    ).headers["location"]
    assessment = client.post(
        project + "/assessments", data={"title": "Regression assessment"}, follow_redirects=False
    ).headers["location"]
    yield client, identifier, project, assessment
    client.close()


def package(info=None):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr(
            "Payload/Test.app/Info.plist",
            plistlib.dumps(info or {"CFBundleIdentifier": "test.regression"}),
        )
    return out.getvalue()


def upload(client, assessment, payload):
    return client.post(
        "/analysis/ipa/upload",
        data={"assessment_id": assessment.rsplit("/", 1)[1]},
        files={"file": ("test.ipa", payload, "application/octet-stream")},
        follow_redirects=False,
    )


def test_analysis_failure_rolls_back_blob_evidence_and_audit_then_retry(engagement, monkeypatch):
    client, _, _, assessment = engagement
    payload = package()
    digest = sha256(payload).hexdigest()
    final = settings.evidence_dir / digest
    # Unique package identity prevents another test's same digest being reused.
    payload = package({"CFBundleIdentifier": uuid4().hex})
    digest = sha256(payload).hexdigest()
    final = settings.evidence_dir / digest
    original = auth.log_audit

    def fail_analysis(*args, **kwargs):
        if args[1] == "analyze":
            raise RuntimeError("injected audit write failure")
        return original(*args, **kwargs)

    monkeypatch.setattr(auth, "log_audit", fail_analysis)
    with pytest.raises(RuntimeError):
        upload(client, assessment, payload)
    aid = assessment.rsplit("/", 1)[1]
    assert db.one("SELECT count(*) AS n FROM evidence WHERE assessment_id=%s", (aid,))["n"] == 0
    assert (
        db.one("SELECT count(*) AS n FROM binary_analyses WHERE assessment_id=%s", (aid,))["n"] == 0
    )
    assert not final.exists()
    monkeypatch.setattr(auth, "log_audit", original)
    first = upload(client, assessment, payload)
    second = upload(client, assessment, payload)
    assert first.status_code == second.status_code == 303
    assert first.headers["location"] == second.headers["location"]
    assert db.one("SELECT count(*) AS n FROM evidence WHERE assessment_id=%s", (aid,))["n"] == 1
    assert (
        db.one("SELECT count(*) AS n FROM binary_analyses WHERE assessment_id=%s", (aid,))["n"] == 1
    )


def test_existing_evidence_can_be_analyzed_and_corruption_is_rejected(engagement):
    client, _, _, assessment = engagement
    payload = package({"CFBundleIdentifier": uuid4().hex})
    response = client.post(
        assessment + "/evidence",
        files={"file": ("test.ipa", payload, "application/octet-stream")},
        follow_redirects=False,
    )
    evidence_id = response.headers["location"].split("=", 1)[1]
    assert upload(client, assessment, payload).status_code == 303
    aid = assessment.rsplit("/", 1)[1]
    assert db.one("SELECT count(*) AS n FROM evidence WHERE assessment_id=%s", (aid,))["n"] == 1
    assert client.get(f"/evidence/{evidence_id}/download").content == payload
    artifact = db.one("SELECT path FROM evidence WHERE id=%s", (evidence_id,))
    path = Path(artifact["path"])
    path.write_bytes(b"corrupt")
    assert client.get(f"/evidence/{evidence_id}/download").status_code == 409
    path.unlink()
    assert client.get(f"/evidence/{evidence_id}/download").status_code == 404
    assert client.get(f"/evidence/{evidence_id}/preview").status_code == 404
    page = client.get(f"/evidence?selected={evidence_id}")
    assert page.status_code == 200 and "Artifact unavailable" in page.text


def test_dynamic_failure_rolls_back_and_activity_totals_are_real(engagement, monkeypatch):
    client, _, _, assessment = engagement
    aid = assessment.rsplit("/", 1)[1]
    original = auth.log_audit
    monkeypatch.setattr(
        auth,
        "log_audit",
        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("injected audit failure")),
    )
    with pytest.raises(RuntimeError):
        client.post("/dynamic/create", data={"assessment_id": aid, "title": "Rollback run"})
    assert db.one("SELECT count(*) AS n FROM dynamic_runs WHERE assessment_id=%s", (aid,))["n"] == 0
    monkeypatch.setattr(auth, "log_audit", original)
    response = client.post(
        "/dynamic/create",
        data={"assessment_id": aid, "title": "Manual run"},
        follow_redirects=False,
    )
    location = response.headers["location"]
    run_id = location.rsplit("/", 1)[1]
    before = db.one("SELECT updated_at FROM dynamic_runs WHERE id=%s", (run_id,))["updated_at"]
    check_id = db.one("SELECT id FROM dynamic_checks WHERE run_id=%s LIMIT 1", (run_id,))["id"]
    assert (
        client.post(
            f"/dynamic/checks/{check_id}",
            data={"status": "passed", "notes": "Manual proof"},
            follow_redirects=False,
        ).status_code
        == 303
    )
    assert (
        db.one("SELECT updated_at FROM dynamic_runs WHERE id=%s", (run_id,))["updated_at"] > before
    )
    before = db.one("SELECT updated_at FROM dynamic_runs WHERE id=%s", (run_id,))["updated_at"]
    assert (
        client.post(
            location + "/logs",
            data={"kind": "trace", "message": "First observation"},
            follow_redirects=False,
        ).status_code
        == 303
    )
    assert (
        db.one("SELECT updated_at FROM dynamic_runs WHERE id=%s", (run_id,))["updated_at"] > before
    )
    db.execute(
        "INSERT INTO dynamic_logs(run_id,kind,message) SELECT %s,'trace','Observation ' || i FROM generate_series(1,400) i",
        (run_id,),
    )
    page = client.get(location)
    assert page.status_code == 200 and "showing 200 of 401 observations" in page.text
    assert "Next observations" in page.text and "operator assertion" in page.text
    assert "Page 3" in client.get(location + "?page=3").text


def test_metadata_audit_rollback_and_complete_report(engagement, monkeypatch):
    client, _, _, assessment = engagement
    aid = assessment.rsplit("/", 1)[1]
    response = client.post(
        assessment + "/evidence",
        data={"notes": "before"},
        files={"file": ("proof.txt", b"proof", "text/plain")},
        follow_redirects=False,
    )
    eid = response.headers["location"].split("=", 1)[1]
    original = auth.log_audit
    monkeypatch.setattr(
        auth, "log_audit", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("audit failure"))
    )
    with pytest.raises(RuntimeError):
        client.post(f"/evidence/{eid}/metadata", data={"notes": "after", "tags": "new"})
    assert db.one("SELECT notes FROM evidence WHERE id=%s", (eid,))["notes"] == "before"
    monkeypatch.setattr(auth, "log_audit", original)
    client.post(f"/evidence/{eid}/metadata", data={"notes": "after", "tags": "new"})
    audit = db.one(
        "SELECT meta FROM audit_log WHERE entity_id=%s AND action='update' ORDER BY id DESC LIMIT 1",
        (eid,),
    )["meta"]
    assert audit["before"]["notes"] == "before" and audit["after"]["notes"] == "after"
    db.execute(
        "INSERT INTO findings(assessment_id,title,severity,cvss) VALUES (%s,'Zero score','info',0.0)",
        (aid,),
    )
    db.execute(
        "INSERT INTO test_cases(assessment_id,title,status) VALUES (%s,'Blocked test','blocked')",
        (aid,),
    )
    assert (
        upload(client, assessment, package({"CFBundleIdentifier": uuid4().hex})).status_code == 303
    )
    location = client.post(
        "/dynamic/create",
        data={"assessment_id": aid, "title": "Report run"},
        follow_redirects=False,
    ).headers["location"]
    client.post(location + "/logs", data={"kind": "trace", "message": "Report observation"})
    result = client.get(assessment + "/report.html")
    assert result.status_code == 200
    assert "attachment" in result.headers["content-disposition"]
    assert "0.0" in result.text and "0 / 1 applicable mapped tests completed" in result.text
    assert (
        "proof.txt" in result.text
        and "test.ipa" in result.text
        and "Report observation" in result.text
    )
    assert "/static/" not in result.text and "<nav" not in result.text and "<style>" in result.text


def test_concurrent_shared_delete_and_upload_preserve_live_blob(engagement):
    client, actor, project, assessment = engagement
    aid = assessment.rsplit("/", 1)[1]
    other = client.post(
        project + "/assessments", data={"title": "Other assessment"}, follow_redirects=False
    ).headers["location"]
    payload = b"concurrency-" + uuid4().bytes
    digest = sha256(payload).hexdigest()
    response = client.post(
        assessment + "/evidence",
        files={"file": ("shared.txt", payload, "text/plain")},
        follow_redirects=False,
    )
    eid = response.headers["location"].split("=", 1)[1]
    gate = threading.Barrier(2)

    def delete():
        c = TestClient(app)
        try:
            c.cookies.set(auth.SESSION_COOKIE, auth.sign_session(actor))
            gate.wait()
            return c.post(f"/evidence/{eid}/delete", follow_redirects=False).status_code
        finally:
            c.close()

    def save():
        c = TestClient(app)
        try:
            c.cookies.set(auth.SESSION_COOKIE, auth.sign_session(actor))
            gate.wait()
            return c.post(
                other + "/evidence",
                files={"file": ("shared.txt", payload, "text/plain")},
                follow_redirects=False,
            ).status_code
        finally:
            c.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        one = pool.submit(delete)
        two = pool.submit(save)
        assert one.result(timeout=30) == two.result(timeout=30) == 303
    row = db.one(
        "SELECT id,path FROM evidence WHERE assessment_id=%s AND sha256=%s",
        (other.rsplit("/", 1)[1], digest),
    )
    assert Path(row["path"]).read_bytes() == payload
    assert client.get(f"/evidence/{row['id']}/download").content == payload
    assert db.one("SELECT count(*) AS n FROM evidence WHERE assessment_id=%s", (aid,))["n"] == 0
    # Parent deletion also preserves a separately referenced digest.
    client.post(assessment + "/evidence", files={"file": ("shared.txt", payload, "text/plain")})
    assert client.post(assessment + "/delete", follow_redirects=False).status_code == 303
    assert Path(row["path"]).read_bytes() == payload
    assert client.post(project + "/delete", follow_redirects=False).status_code == 303
    assert not Path(row["path"]).exists()
