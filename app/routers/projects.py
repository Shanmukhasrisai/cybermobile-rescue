from __future__ import annotations

from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates

from .. import auth, db

router = APIRouter()
templates = Jinja2Templates(directory=str(Path(__file__).parent.parent.parent / "templates"))


def _ctx(request: Request, **extra: object) -> dict[str, object]:
    return {"request": request, "user": auth.current_user(request), **extra}


@router.get("/projects", response_class=HTMLResponse)
def list_projects(request: Request) -> HTMLResponse:
    user = auth.require_user(request)
    if user["role"] == "admin":
        rows = db.query("SELECT * FROM projects ORDER BY created_at DESC")
    else:
        rows = db.query(
            "SELECT * FROM projects WHERE owner_id = %s ORDER BY created_at DESC",
            (user["id"],),
        )
    return templates.TemplateResponse("projects_list.html", _ctx(request, projects=rows))


@router.post("/projects")
def create_project(
    request: Request,
    name: str = Form(...),
    client: str = Form(""),
    description: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    if user["role"] == "viewer":
        raise HTTPException(403, "Viewers cannot create projects")
    row = db.one(
        "INSERT INTO projects(name, client, description, owner_id) VALUES (%s,%s,%s,%s) RETURNING id",
        (name.strip(), client.strip() or None, description.strip() or None, user["id"]),
    )
    assert row is not None
    auth.log_audit(user["id"], "create", "project", str(row["id"]))
    return RedirectResponse(f"/projects/{row['id']}", status_code=303)


@router.get("/projects/{project_id}", response_class=HTMLResponse)
def project_detail(request: Request, project_id: UUID) -> HTMLResponse:
    user = auth.require_user(request)
    project = db.one("SELECT * FROM projects WHERE id = %s", (project_id,))
    if not auth.can_access_project(user, project):
        raise HTTPException(404, "Not found")
    assessments = db.query(
        "SELECT * FROM assessments WHERE project_id = %s ORDER BY created_at DESC",
        (project_id,),
    )
    return templates.TemplateResponse(
        "project_detail.html", _ctx(request, project=project, assessments=assessments)
    )


@router.post("/projects/{project_id}/delete")
def delete_project(request: Request, project_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    project = db.one("SELECT * FROM projects WHERE id = %s", (project_id,))
    if not auth.can_access_project(user, project) or user["role"] == "viewer":
        raise HTTPException(403, "Forbidden")
    db.execute("DELETE FROM projects WHERE id = %s", (project_id,))
    auth.log_audit(user["id"], "delete", "project", str(project_id))
    return RedirectResponse("/projects", status_code=303)
