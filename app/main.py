from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Form, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from . import auth, db
from .routers import assessments, evidence, findings, projects, reports

BASE = Path(__file__).parent.parent
templates = Jinja2Templates(directory=str(BASE / "templates"))

app = FastAPI(title="CyberMobilePenTest", docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=str(BASE / "static")), name="static")


@app.on_event("startup")
def _startup() -> None:
    # Fire-and-forget schema bootstrap so the app boots even when Postgres
    # is temporarily unreachable (dev sandboxes, container startup races).
    import threading

    def _init() -> None:
        try:
            db.init_schema()
        except Exception as exc:  # noqa: BLE001
            print(f"[cmpt] schema init deferred: {exc}")

    threading.Thread(target=_init, daemon=True).start()


def _ctx(request: Request, **extra: object) -> dict[str, object]:
    return {"request": request, "user": auth.current_user(request), **extra}


@app.get("/", response_class=HTMLResponse)
def dashboard(request: Request) -> HTMLResponse:
    user = auth.current_user(request)
    if not user:
        return RedirectResponse("/login", status_code=303)  # type: ignore[return-value]
    counts = db.one(
        """
        SELECT
          (SELECT count(*) FROM projects)   AS projects,
          (SELECT count(*) FROM assessments) AS assessments,
          (SELECT count(*) FROM findings)    AS findings,
          (SELECT count(*) FROM evidence)    AS evidence
        """
    ) or {}
    recent = db.query(
        "SELECT action, entity, entity_id, at FROM audit_log ORDER BY at DESC LIMIT 15"
    )
    return templates.TemplateResponse(
        "dashboard.html", _ctx(request, counts=counts, recent=recent)
    )


@app.get("/login", response_class=HTMLResponse)
def login_form(request: Request) -> HTMLResponse:
    return templates.TemplateResponse("login.html", _ctx(request, error=None))


@app.post("/login", response_class=HTMLResponse)
def login_submit(
    request: Request, email: str = Form(...), password: str = Form(...)
) -> HTMLResponse:
    user = auth.authenticate(email, password)
    if not user:
        return templates.TemplateResponse(
            "login.html", _ctx(request, error="Invalid credentials"), status_code=401
        )
    resp = RedirectResponse("/", status_code=303)
    resp.set_cookie(
        auth.SESSION_COOKIE,
        auth.sign_session(user["id"]),
        httponly=True,
        samesite="lax",
        max_age=60 * 60 * 12,
    )
    auth.log_audit(user["id"], "login", "user", user["id"])
    return resp  # type: ignore[return-value]


@app.post("/logout")
def logout(request: Request) -> RedirectResponse:
    user = auth.current_user(request)
    if user:
        auth.log_audit(user["id"], "logout", "user", user["id"])
    resp = RedirectResponse("/login", status_code=303)
    resp.delete_cookie(auth.SESSION_COOKIE)
    return resp


app.include_router(projects.router)
app.include_router(assessments.router)
app.include_router(findings.router)
app.include_router(evidence.router)
app.include_router(reports.router)
