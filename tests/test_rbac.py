from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.responses import HTMLResponse
from fastapi.testclient import TestClient

from app import auth, main
from app.routers import assessments


def test_viewer_cannot_change_assessment_status(monkeypatch):
    monkeypatch.setattr(
        auth,
        "require_user",
        lambda _request: {"id": str(uuid4()), "email": "viewer@example.com", "role": "viewer"},
    )

    with pytest.raises(HTTPException) as exc_info:
        assessments.set_status(MagicMock(), uuid4(), "done")

    assert exc_info.value.status_code == 403


def test_non_admin_dashboard_scopes_counts_and_activity(monkeypatch):
    user_id = str(uuid4())
    user = {"id": user_id, "email": "tester@example.com", "role": "tester"}
    calls = {}

    def fake_one(sql, params=None):
        calls["counts"] = (sql, params)
        return {"projects": 1, "assessments": 2, "findings": 3, "evidence": 4}

    def fake_query(sql, params=None):
        calls["recent"] = (sql, params)
        return []

    monkeypatch.setattr(main.auth, "current_user", lambda _request: user)
    monkeypatch.setattr(main.db, "one", fake_one)
    monkeypatch.setattr(main.db, "query", fake_query)
    monkeypatch.setattr(
        main.templates,
        "TemplateResponse",
        lambda _name, _context: HTMLResponse("dashboard"),
    )

    response = main.dashboard(MagicMock())

    assert response.status_code == 200
    assert calls["counts"][1] == (user_id, user_id, user_id, user_id)
    assert "owner_id" in calls["counts"][0]
    assert calls["recent"][1] == (user_id,)
    assert "actor_id" in calls["recent"][0]


def test_invalid_uuid_route_is_rejected_before_database_access():
    client = TestClient(main.app)

    response = client.get("/projects/not-a-uuid")

    assert response.status_code == 422
