from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.routers import evidence


class FakeUpload:
    content_type = "text/plain"
    filename = "large.txt"

    def __init__(self, payload):
        self._payload = payload

    async def read(self, _size):
        payload = self._payload
        self._payload = b""
        return payload


@pytest.mark.asyncio
async def test_oversized_upload_removes_temporary_file(monkeypatch, tmp_path):
    monkeypatch.setattr(
        evidence,
        "settings",
        SimpleNamespace(evidence_dir=tmp_path, max_upload_bytes=4),
    )
    monkeypatch.setattr(
        evidence.auth,
        "require_user",
        lambda _request: {"id": str(uuid4()), "role": "tester"},
    )
    monkeypatch.setattr(evidence, "load_assessment", lambda *_args: (MagicMock(), MagicMock()))
    monkeypatch.setattr(evidence, "validate_finding", lambda *_args: None)

    with pytest.raises(HTTPException) as exc_info:
        await evidence.upload(
            MagicMock(), uuid4(), FakeUpload(b"too large"), finding_id="", tags="", notes=""
        )

    assert exc_info.value.status_code == 413
    assert list(tmp_path.iterdir()) == []
