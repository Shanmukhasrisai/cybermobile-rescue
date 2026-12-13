import os
import shutil
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def test_config_loads_project_env_without_exported_variables(tmp_path):
    app_dir = tmp_path / "app"
    app_dir.mkdir()
    shutil.copy2(PROJECT_ROOT / "app" / "__init__.py", app_dir / "__init__.py")
    shutil.copy2(PROJECT_ROOT / "app" / "config.py", app_dir / "config.py")
    evidence_dir = tmp_path / "evidence"
    (tmp_path / ".env").write_text(
        "DATABASE_URL=postgresql://tester:secret@localhost:5432/testdb\n"
        "SESSION_SECRET=test-only-session-secret-with-at-least-32-characters\n"
        f"EVIDENCE_DIR={evidence_dir}\n",
        encoding="utf-8",
    )
    env = os.environ.copy()
    for key in ("DATABASE_URL", "SESSION_SECRET", "EVIDENCE_DIR"):
        env.pop(key, None)
    env["PYTHONPATH"] = str(tmp_path)

    result = subprocess.run(
        [
            sys.executable,
            "-c",
            "from app.config import settings; "
            "assert settings.database_url.endswith('/testdb'); "
            "assert len(settings.session_secret) >= 32",
        ],
        cwd="/tmp",
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    assert evidence_dir.is_dir()
