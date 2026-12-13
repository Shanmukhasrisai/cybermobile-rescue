from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from .. import auth, db
from ..artifacts import delete_with_artifacts
from .common import ctx, load_project, parse_csv, require_write, templates

router = APIRouter()


@router.get("/projects", response_class=HTMLResponse)
def list_projects(request: Request) -> HTMLResponse:
    user = auth.require_user(request)
    scope = "" if user["role"] == "admin" else "WHERE p.owner_id = %s"
    params = () if user["role"] == "admin" else (user["id"],)
    rows = db.query(
        "SELECT p.*, (SELECT count(*) FROM assessments a WHERE a.project_id=p.id) AS assessment_count "
        f"FROM projects p {scope} ORDER BY p.updated_at DESC, p.created_at DESC",
        params,
    )
    return templates.TemplateResponse("projects_list.html", ctx(request, projects=rows))


@router.post("/projects")
def create_project(
    request: Request,
    name: str = Form(...),
    client: str = Form(""),
    description: str = Form(""),
    platform: str = Form("Android"),
    package_name: str = Form(""),
    version: str = Form(""),
    scope: str = Form(""),
    sdks: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    if platform not in ("Android", "iOS", "Both"):
        raise HTTPException(400, "Invalid platform")
    row = db.one(
        """
        INSERT INTO projects(name,client,description,owner_id,platform,package_name,version,scope,sdks)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id
        """,
        (
            name.strip(),
            client.strip() or None,
            description.strip() or None,
            user["id"],
            platform,
            package_name.strip() or None,
            version.strip() or None,
            scope.strip() or None,
            parse_csv(sdks),
        ),
    )
    assert row is not None
    auth.log_audit(user["id"], "create", "project", str(row["id"]))
    return RedirectResponse(f"/projects/{row['id']}", status_code=303)


@router.get("/projects/{project_id}", response_class=HTMLResponse)
def project_detail(request: Request, project_id: UUID) -> HTMLResponse:
    user = auth.require_user(request)
    project = load_project(project_id, user)
    assessments = db.query(
        """
        SELECT a.*, (SELECT count(*) FROM findings f WHERE f.assessment_id=a.id) AS finding_count,
          (SELECT count(*) FROM test_cases t WHERE t.assessment_id=a.id) AS test_count
        FROM assessments a WHERE project_id=%s ORDER BY created_at DESC
        """,
        (project_id,),
    )
    return templates.TemplateResponse(
        "project_detail.html", ctx(request, project=project, assessments=assessments)
    )


@router.post("/projects/{project_id}/edit")
def edit_project(
    request: Request,
    project_id: UUID,
    name: str = Form(...),
    client: str = Form(""),
    description: str = Form(""),
    platform: str = Form("Android"),
    package_name: str = Form(""),
    version: str = Form(""),
    scope: str = Form(""),
    sdks: str = Form(""),
) -> RedirectResponse:
    user = auth.require_user(request)
    load_project(project_id, user)
    require_write(user)
    if platform not in ("Android", "iOS", "Both"):
        raise HTTPException(400, "Invalid platform")
    db.execute(
        """
        UPDATE projects SET name=%s,client=%s,description=%s,platform=%s,package_name=%s,
          version=%s,scope=%s,sdks=%s,updated_at=now() WHERE id=%s
        """,
        (
            name.strip(),
            client.strip() or None,
            description.strip() or None,
            platform,
            package_name.strip() or None,
            version.strip() or None,
            scope.strip() or None,
            parse_csv(sdks),
            project_id,
        ),
    )
    auth.log_audit(user["id"], "update", "project", str(project_id))
    return RedirectResponse(f"/projects/{project_id}", status_code=303)


@router.post("/projects/{project_id}/delete")
def delete_project(request: Request, project_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    load_project(project_id, user)
    require_write(user)
    evidence = db.query(
        "SELECT e.id,e.sha256,e.path FROM evidence e JOIN assessments a ON a.id=e.assessment_id "
        "WHERE a.project_id=%s",
        (project_id,),
    )
    assessment_ids = [
        row["id"]
        for row in db.query("SELECT id FROM assessments WHERE project_id=%s", (project_id,))
    ]
    delete_with_artifacts(
        "DELETE FROM projects WHERE id=%s",
        (project_id,),
        evidence,
        user["id"],
        "project",
        str(project_id),
        assessment_ids=assessment_ids,
        selector=(
            "SELECT e.id,e.sha256,e.path FROM evidence e JOIN assessments a ON a.id=e.assessment_id WHERE a.project_id=%s",
            (project_id,),
        ),
    )
    return RedirectResponse("/projects", status_code=303)
