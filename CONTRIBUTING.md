# Contributing to CyberMobile Rescue

Thanks for your interest in improving CyberMobile Rescue! This project is a
Linux-native mobile security assessment portal built with Python, FastAPI, and PostgreSQL.

## Ways to contribute

- Report bugs and request features via GitHub Issues.
- Improve documentation (README, docs/, inline docstrings).
- Send pull requests for bug fixes and new features.
- Add tests for uncovered code paths.

## Development setup

```bash
git clone https://github.com/Shanmukhasrisai/cybermobile-rescue.git
cd cybermobile-rescue
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
```

Run the local dev stack with Docker:

```bash
docker compose up --build
```

## Coding standards

- **Language:** Python 3.11+, type hints where practical.
- **Style:** enforced by `ruff` (see `pyproject.toml`).
- **Types:** checked by `mypy app`.
- **Tests:** `pytest -q` must pass. Add tests for new behavior.
- **Commits:** use clear, imperative subject lines (e.g. "Add MIME sniffing to evidence upload").
- **Branches:** feature branches off `main`; open a PR when ready.

Before opening a PR, run:

```bash
ruff check .
mypy app
pytest -q
```

## Pull request checklist

- [ ] Tests added or updated
- [ ] `ruff`, `mypy`, and `pytest` pass locally
- [ ] Docs updated if behavior or config changed
- [ ] No secrets, credentials, or client data committed

## Adding a new module

1. Create the router under `app/routers/<name>.py`.
2. Mount it in `app/main.py`.
3. Add Jinja2 templates under `templates/`.
4. Add tests under `tests/`.
5. Document any new environment variables in `.env.example` and README.

## Reporting security issues

Do **not** open a public issue. See [SECURITY.md](SECURITY.md).

## Code of Conduct

Be respectful. Assume good intent. Harassment or discrimination will not be
tolerated in issues, PRs, or discussions.
