import time
from unittest.mock import patch
from uuid import uuid4

from app import auth


def test_session_signing_roundtrip():
    tok = auth.sign_session("11111111-1111-1111-1111-111111111111")
    assert auth.read_session(tok) == "11111111-1111-1111-1111-111111111111"
    assert auth.read_session(None) is None
    assert auth.read_session("garbage") is None


def test_authenticate_returns_json_serializable_user_id(monkeypatch):
    user_id = uuid4()
    monkeypatch.setattr(
        auth.db,
        "one",
        lambda _sql, _params: {
            "id": user_id,
            "email": "admin@example.test",
            "password_hash": "hash",
            "role": "admin",
        },
    )
    monkeypatch.setattr(auth, "verify_password", lambda _password, _hash: True)

    user = auth.authenticate("admin@example.test", "password")

    assert user is not None
    assert user["id"] == str(user_id)
    assert auth.read_session(auth.sign_session(user["id"])) == str(user_id)


def test_session_expires_after_twelve_hours():
    tok = auth.sign_session("11111111-1111-1111-1111-111111111111")
    future = int(time.time()) + auth.SESSION_MAX_AGE + 1

    with patch("itsdangerous.timed.TimestampSigner.get_timestamp", return_value=future):
        assert auth.read_session(tok) is None
