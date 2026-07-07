from app import auth


def test_session_signing_roundtrip():
    tok = auth.sign_session("11111111-1111-1111-1111-111111111111")
    assert auth.read_session(tok) == "11111111-1111-1111-1111-111111111111"
    assert auth.read_session(None) is None
    assert auth.read_session("garbage") is None
