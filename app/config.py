from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env", override=False)


@dataclass(frozen=True)
class Settings:
    database_url: str
    session_secret: str
    evidence_dir: Path
    max_upload_bytes: int
    host: str
    port: int


def load_settings() -> Settings:
    evidence_dir = Path(os.getenv("EVIDENCE_DIR", "./data/evidence")).resolve()
    evidence_dir.mkdir(parents=True, exist_ok=True)
    return Settings(
        database_url=os.environ.get("DATABASE_URL", "postgresql://cmpt:cmpt@localhost:5432/cmpt"),
        session_secret=os.environ.get("SESSION_SECRET", "dev-insecure-secret"),
        evidence_dir=evidence_dir,
        max_upload_bytes=int(os.getenv("MAX_UPLOAD_MB", "500")) * 1024 * 1024,
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", "8080")),
    )


settings = load_settings()
