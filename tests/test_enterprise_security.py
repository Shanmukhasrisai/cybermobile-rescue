from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app import auth
from app.routers import dynamic, test_cases, threat
from app.routers.common import parse_tags, validate_finding


def test_viewer_cannot_create_dynamic_run(monkeypatch):
    monkeypatch.setattr(auth, "require_user", lambda _request: {"id": uuid4(), "role": "viewer"})
    with pytest.raises(HTTPException) as exc_info:
        dynamic.create(MagicMock(), uuid4(), "Run", "Device", "Android", "com.example")
    assert exc_info.value.status_code == 403


def test_viewer_cannot_create_test_case(monkeypatch):
    monkeypatch.setattr(auth, "require_user", lambda _request: {"id": uuid4(), "role": "viewer"})
    with pytest.raises(HTTPException) as exc_info:
        test_cases.create_global(MagicMock(), uuid4(), "Test", "", "", "", "MASVS-STORAGE", "")
    assert exc_info.value.status_code == 403


def test_viewer_cannot_create_advisory(monkeypatch):
    monkeypatch.setattr(auth, "require_user", lambda _request: {"id": uuid4(), "role": "viewer"})
    with pytest.raises(HTTPException) as exc_info:
        threat.create_manual(MagicMock(), "Advisory", "", "med", "all", "")
    assert exc_info.value.status_code == 403


def test_advisory_rejects_non_https_reference(monkeypatch):
    monkeypatch.setattr(auth, "require_user", lambda _request: {"id": uuid4(), "role": "tester"})
    with pytest.raises(HTTPException) as exc_info:
        threat.create_manual(MagicMock(), "Advisory", "", "med", "all", "javascript:alert(1)")
    assert exc_info.value.status_code == 400


def test_finding_link_must_belong_to_assessment(monkeypatch):
    assessment_id = uuid4()
    monkeypatch.setattr(
        "app.routers.common.db.one",
        lambda *_args: {"assessment_id": uuid4()},
    )
    with pytest.raises(HTTPException) as exc_info:
        validate_finding(assessment_id, str(uuid4()))
    assert exc_info.value.status_code == 400


def test_evidence_tags_are_normalized_and_deduplicated():
    assert parse_tags("Network, verified!, network, chain_of_custody") == [
        "network",
        "verified",
        "chain_of_custody",
    ]
