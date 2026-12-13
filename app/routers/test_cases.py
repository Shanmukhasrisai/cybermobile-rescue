from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from .. import auth, db
from .common import (
    MASVS_CATEGORIES,
    TEST_CASE_STATUSES,
    assessment_options,
    ctx,
    load_assessment,
    require_write,
    templates,
)

router = APIRouter()
_ASSESSMENT_FORM = Form(...)


def _load(test_case_id: UUID, user: dict[str, Any]) -> dict[str, Any]:
    row = db.one("SELECT * FROM test_cases WHERE id = %s", (test_case_id,))
    if not row:
        raise HTTPException(404, "Not found")
    load_assessment(row["assessment_id"], user)
    return row


def _create(
    user: dict[str, Any],
    assessment_id: UUID,
    title: str,
    description: str,
    steps: str,
    expected_result: str,
    masvs_category: str,
    mastg_test: str,
) -> RedirectResponse:
    require_write(user)
    load_assessment(assessment_id, user)
    if masvs_category not in MASVS_CATEGORIES:
        raise HTTPException(400, "Invalid MASVS category")
    if not title.strip():
        raise HTTPException(400, "Title is required")
    row = db.one(
        """
        INSERT INTO test_cases(assessment_id, title, description, steps, expected_result,
          masvs_category, mastg_test)
        VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING id
        """,
        (
            assessment_id,
            title.strip(),
            description.strip() or None,
            steps.strip() or None,
            expected_result.strip() or None,
            masvs_category,
            mastg_test.strip() or None,
        ),
    )
    assert row is not None
    auth.log_audit(user["id"], "create", "test_case", str(row["id"]))
    return RedirectResponse(f"/test-cases/{row['id']}", status_code=303)


@router.get("/test-cases", response_class=HTMLResponse)
def list_test_cases(request: Request) -> HTMLResponse:
    user = auth.require_user(request)
    if user["role"] == "admin":
        rows = db.query(
            "SELECT t.*, a.title AS assessment_title, p.name AS project_name "
            "FROM test_cases t JOIN assessments a ON a.id=t.assessment_id "
            "JOIN projects p ON p.id=a.project_id ORDER BY t.updated_at DESC"
        )
    else:
        rows = db.query(
            "SELECT t.*, a.title AS assessment_title, p.name AS project_name "
            "FROM test_cases t JOIN assessments a ON a.id=t.assessment_id "
            "JOIN projects p ON p.id=a.project_id WHERE p.owner_id=%s ORDER BY t.updated_at DESC",
            (user["id"],),
        )
    return templates.TemplateResponse(
        "test_cases.html",
        ctx(
            request,
            test_cases=rows,
            assessments=assessment_options(user),
            categories=MASVS_CATEGORIES,
            selected=None,
        ),
    )


@router.post("/test-cases/create")
def create_global(
    request: Request,
    assessment_id: UUID = _ASSESSMENT_FORM,
    title: str = Form(...),
    description: str = Form(""),
    steps: str = Form(""),
    expected_result: str = Form(""),
    masvs_category: str = Form("MASVS-STORAGE"),
    mastg_test: str = Form(""),
) -> RedirectResponse:
    return _create(
        auth.require_user(request),
        assessment_id,
        title,
        description,
        steps,
        expected_result,
        masvs_category,
        mastg_test,
    )


@router.post("/assessments/{assessment_id}/test-cases")
def create(
    request: Request,
    assessment_id: UUID,
    title: str = Form(...),
    description: str = Form(""),
    steps: str = Form(""),
    expected_result: str = Form(""),
    masvs_category: str = Form("MASVS-STORAGE"),
    mastg_test: str = Form(""),
) -> RedirectResponse:
    return _create(
        auth.require_user(request),
        assessment_id,
        title,
        description,
        steps,
        expected_result,
        masvs_category,
        mastg_test,
    )


@router.get("/test-cases/{test_case_id}", response_class=HTMLResponse)
def detail(request: Request, test_case_id: UUID) -> HTMLResponse:
    user = auth.require_user(request)
    test_case = _load(test_case_id, user)
    assessment, project = load_assessment(test_case["assessment_id"], user)
    return templates.TemplateResponse(
        "test_case_detail.html",
        ctx(
            request,
            test_case=test_case,
            assessment=assessment,
            project=project,
            categories=MASVS_CATEGORIES,
            statuses=TEST_CASE_STATUSES,
        ),
    )


@router.post("/test-cases/{test_case_id}/edit")
def edit(
    request: Request,
    test_case_id: UUID,
    title: str = Form(...),
    description: str = Form(""),
    steps: str = Form(""),
    expected_result: str = Form(""),
    result_notes: str = Form(""),
    masvs_category: str = Form("MASVS-STORAGE"),
    mastg_test: str = Form(""),
    status: str = Form("pending"),
) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    _load(test_case_id, user)
    if masvs_category not in MASVS_CATEGORIES or status not in TEST_CASE_STATUSES:
        raise HTTPException(400, "Invalid category or status")
    db.execute(
        """
        UPDATE test_cases SET title=%s, description=%s, steps=%s, expected_result=%s,
          result_notes=%s, masvs_category=%s, mastg_test=%s, status=%s, updated_at=now()
        WHERE id=%s
        """,
        (
            title.strip(),
            description.strip() or None,
            steps.strip() or None,
            expected_result.strip() or None,
            result_notes.strip() or None,
            masvs_category,
            mastg_test.strip() or None,
            status,
            test_case_id,
        ),
    )
    auth.log_audit(user["id"], "update", "test_case", str(test_case_id), {"status": status})
    return RedirectResponse(f"/test-cases/{test_case_id}", status_code=303)


@router.post("/test-cases/{test_case_id}/status")
def set_status(request: Request, test_case_id: UUID, status: str = Form(...)) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    _load(test_case_id, user)
    if status not in TEST_CASE_STATUSES:
        raise HTTPException(400, "Invalid status")
    db.execute(
        "UPDATE test_cases SET status=%s, updated_at=now() WHERE id=%s",
        (status, test_case_id),
    )
    auth.log_audit(user["id"], "status", "test_case", str(test_case_id), {"status": status})
    return RedirectResponse(f"/test-cases/{test_case_id}", status_code=303)


@router.post("/test-cases/{test_case_id}/delete")
def delete(request: Request, test_case_id: UUID) -> RedirectResponse:
    user = auth.require_user(request)
    require_write(user)
    test_case = _load(test_case_id, user)
    db.execute("DELETE FROM test_cases WHERE id=%s", (test_case_id,))
    auth.log_audit(user["id"], "delete", "test_case", str(test_case_id))
    return RedirectResponse(f"/assessments/{test_case['assessment_id']}", status_code=303)
