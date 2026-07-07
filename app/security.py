from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import BinaryIO

from passlib.hash import argon2

# MIME allowlist for evidence uploads.
ALLOWED_MIME_PREFIXES = (
    "image/",
    "text/",
    "application/pdf",
    "application/zip",
    "application/x-zip-compressed",
    "application/vnd.android.package-archive",  # apk
    "application/octet-stream",  # apk/ipa/pcap fallback
    "application/vnd.tcpdump.pcap",
)

_SAFE_NAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def hash_password(pw: str) -> str:
    return argon2.hash(pw)


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return argon2.verify(pw, hashed)
    except (ValueError, TypeError):
        return False


def sha256_stream(fp: BinaryIO, chunk: int = 1024 * 1024) -> tuple[str, int]:
    h = hashlib.sha256()
    total = 0
    while True:
        buf = fp.read(chunk)
        if not buf:
            break
        h.update(buf)
        total += len(buf)
    return h.hexdigest(), total


def sha256_file(path: Path) -> str:
    with path.open("rb") as f:
        return sha256_stream(f)[0]


def safe_filename(name: str) -> str:
    name = name.replace("\\", "/").split("/")[-1]
    cleaned = _SAFE_NAME_RE.sub("_", name).strip("._-") or "file"
    return cleaned[:200]


def mime_allowed(mime: str) -> bool:
    return any(mime.startswith(p) for p in ALLOWED_MIME_PREFIXES)
