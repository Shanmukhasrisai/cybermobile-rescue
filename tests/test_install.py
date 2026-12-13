import shutil
import subprocess
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def test_install_regenerates_incomplete_env(tmp_path):
    shutil.copy2(PROJECT_ROOT / "install.sh", tmp_path / "install.sh")
    shutil.copy2(PROJECT_ROOT / ".env.example", tmp_path / ".env.example")
    (tmp_path / ".env").write_text("UNRELATED_SETTING=stale\n", encoding="utf-8")

    result = subprocess.run(
        ["bash", "-c", "source ./install.sh; setup_env"],
        cwd=tmp_path,
        capture_output=True,
        text=True,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    env_text = (tmp_path / ".env").read_text(encoding="utf-8")
    assert "DATABASE_URL=postgresql://" in env_text
    assert "SESSION_SECRET=change-me-to-a-long-random-string" not in env_text
    secret = next(
        line.split("=", 1)[1]
        for line in env_text.splitlines()
        if line.startswith("SESSION_SECRET=")
    )
    assert len(secret) >= 32
