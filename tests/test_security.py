from io import BytesIO

from app.security import (
    hash_password,
    mime_allowed,
    safe_filename,
    sha256_stream,
    verify_password,
)


def test_password_roundtrip():
    h = hash_password("correct horse battery staple")
    assert verify_password("correct horse battery staple", h)
    assert not verify_password("wrong", h)


def test_sha256_stream_known_vector():
    fp = BytesIO(b"abc")
    digest, size = sha256_stream(fp)
    assert size == 3
    assert digest == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"


def test_safe_filename_strips_paths():
    assert safe_filename("../../etc/passwd") == "passwd"
    assert safe_filename("weird name!.png") == "weird_name_.png"
    assert safe_filename("") == "file"


def test_mime_allowlist():
    assert mime_allowed("image/png")
    assert mime_allowed("application/pdf")
    assert mime_allowed("application/vnd.android.package-archive")
    assert not mime_allowed("application/x-msdownload")
    assert not mime_allowed("text/html; charset=utf-8") is False  # text/* allowed
