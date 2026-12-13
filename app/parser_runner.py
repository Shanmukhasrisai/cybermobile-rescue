from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

PARSER_TIMEOUT_SECONDS = 25
MAX_RESULT_BYTES = 8 * 1024 * 1024


def parse_package(kind: str, path: Path) -> dict[str, Any]:
    with tempfile.TemporaryFile() as output:
        try:
            completed = subprocess.run(
                [sys.executable, "-m", "app.parser_worker", kind, str(path)],
                cwd=Path(__file__).resolve().parent.parent,
                stdout=output,
                stderr=subprocess.DEVNULL,
                timeout=PARSER_TIMEOUT_SECONDS,
                check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise ValueError("Package parsing exceeded its time limit") from exc
        output.seek(0)
        payload = output.read(MAX_RESULT_BYTES + 1)
    if completed.returncode or len(payload) > MAX_RESULT_BYTES:
        raise ValueError("Package parser exceeded its resource budget")
    try:
        data = json.loads(payload)
    except (ValueError, UnicodeDecodeError) as exc:
        raise ValueError("Package parser could not validate this file") from exc
    if not isinstance(data, dict) or "error" in data or not isinstance(data.get("result"), dict):
        raise ValueError("Invalid or unsupported package structure")
    return data["result"]
