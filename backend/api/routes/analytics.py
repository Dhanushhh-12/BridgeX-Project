"""
backend/api/routes/analytics.py - Step 14.17: Paginated tasks listing/updates,
unified platform database analytics (/api/v1/analytics), and audit logs.
"""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from backend.api.deps import get_current_user, require_roles
from backend.api.routes.projects import _validate_update_date
from backend.db.database import get_db_connection, get_server_time_payload, utc_now_iso
from backend.services.platform_db_service import (
    get_platform_analytics_summary,
    is_project_accessible,
    recalculate_project_progress_in_db,
    record_audit_event,
    record_progress_snapshot,
    serialize_task,
)

router = APIRouter(prefix="/api/v1", tags=["Platform Integration & Analytics"])


class TaskUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["Completed", "In Progress", "Pending", "Delayed"] | None = None
    actual_progress_pct: float | None = Field(default=None, ge=0.0, le=100.0, allow_inf_nan=False)
    actual_duration_days: float | None = Field(default=None, ge=0.1, le=1000.0, allow_inf_nan=False)
    update_date: str | None = Field(default=None, max_length=20)
    description: str | None = Field(default=None, max_length=500)


@router.get("/tasks")
def list_tasks(
    project_code: str | None = Query(default=None, max_length=40),
    status: str | None = Query(default=None, max_length=30),
    category: str | None = Query(default=None, max_length=60),
    search: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0, le=5000),
    current_user: dict = Depends(get_current_user),
):
    """List persisted construction tasks with RBAC project scoping and pagination."""
    role = current_user["role"]

    with get_db_connection() as conn:
        proj_rows = conn.execute("SELECT * FROM projects ORDER BY id ASC;").fetchall()
        accessible_codes = {
            r["project_code"].upper() for r in proj_rows if is_project_accessible(r, current_user)
        }
        rows = conn.execute(
            """
            SELECT t.*, p.name AS project_name
            FROM construction_tasks t
            JOIN projects p ON lower(p.project_code) = lower(t.project_code)
            ORDER BY t.id ASC;
            """
        ).fetchall()

    tasks = [serialize_task(r) for r in rows if r["project_code"].upper() in accessible_codes]

    if project_code and project_code.lower() != "all":
        tasks = [t for t in tasks if t["project_code"].lower() == project_code.strip().lower()]
    if status and status.lower() != "all":
        tasks = [t for t in tasks if t["status"].lower() == status.strip().lower()]
    if category and category.lower() != "all":
        tasks = [t for t in tasks if t["category"].lower() == category.strip().lower()]
    if search and search.strip():
        q = search.strip().lower()
        tasks = [
            t
            for t in tasks
            if q in t["task_code"].lower()
            or q in t["task_name"].lower()
            or q in t["project_code"].lower()
            or q in t["contractor"].lower()
            or q in t["category"].lower()
        ]

    total = len(tasks)
    paged = tasks[offset : offset + limit]

    return {
        "status": "success",
        "role": role,
        "scoped_to_assigned": role == "project_manager",
        "total": total,
        "count": len(paged),
        "tasks": paged,
    }


@router.patch("/tasks/{task_code}")
def update_task(
    task_code: str,
    payload: TaskUpdateRequest,
    current_user: dict = Depends(require_roles("administrator", "project_manager")),
):
    """Update task progress/status (Administrator or assigned Project Manager only)."""
    clean_code = task_code.strip().upper()
    with get_db_connection() as conn:
        row = conn.execute(
            "SELECT * FROM construction_tasks WHERE lower(task_code) = lower(?);",
            (clean_code,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail=f"Task '{clean_code}' was not found.")

        if current_user["role"] == "project_manager":
            assigned = {c.upper() for c in current_user.get("assigned_projects", [])}
            if row["project_code"].upper() not in assigned:
                raise HTTPException(
                    status_code=403,
                    detail=(
                        f"Access denied: Project Manager is not assigned to project "
                        f"'{row['project_code']}'."
                    ),
                )

        next_status = payload.status if payload.status is not None else row["status"]
        next_actual_pct = (
            float(payload.actual_progress_pct)
            if payload.actual_progress_pct is not None
            else float(row["actual_progress_pct"])
        )
        next_actual_days = (
            float(payload.actual_duration_days)
            if payload.actual_duration_days is not None
            else row["actual_duration_days"]
        )

        resolved_update_date = _validate_update_date(payload.update_date)
        snapshot_notes = (
            payload.description.strip()
            if payload.description is not None and payload.description.strip()
            else f"Task progress updated from {float(row['actual_progress_pct'])}% to {next_actual_pct}%"
        )

        now = utc_now_iso()
        conn.execute(
            """
            UPDATE construction_tasks
            SET status = ?, actual_progress_pct = ?, actual_duration_days = ?,
                updated_by = ?, updated_at = ?
            WHERE id = ?;
            """,
            (
                next_status,
                next_actual_pct,
                next_actual_days,
                current_user["id"],
                now,
                row["id"],
            ),
        )
        record_progress_snapshot(
            conn,
            entity_type="task",
            entity_code=row["task_code"],
            project_code=row["project_code"],
            planned_progress_pct=float(row["planned_progress_pct"]),
            actual_progress_pct=next_actual_pct,
            actual_duration_days=next_actual_days,
            status=next_status,
            notes=snapshot_notes,
            actor_user=current_user,
            recorded_at=now,
            update_date=resolved_update_date,
        )
        recalculate_project_progress_in_db(
            conn,
            row["project_code"],
            current_user["id"],
            actor_user=current_user,
            notes=f"Updated from task {row['task_code']} ({next_actual_pct}%)",
            update_date=resolved_update_date,
        )
        updated = conn.execute(
            """
            SELECT t.*, p.name AS project_name
            FROM construction_tasks t
            JOIN projects p ON lower(p.project_code) = lower(t.project_code)
            WHERE t.id = ?;
            """,
            (row["id"],),
        ).fetchone()

    record_audit_event(
        action="task_updated",
        entity_type="construction_task",
        entity_id=clean_code,
        details=f"status={next_status}, progress={next_actual_pct}%",
        actor_user=current_user,
    )
    return {"status": "success", "task": serialize_task(updated)}


@router.get("/tasks/{task_code}/history")
def get_task_progress_history(
    task_code: str,
    limit: int = Query(default=50, ge=1, le=200),
    current_user: dict = Depends(get_current_user),
):
    """Return preserved chronological progress snapshots for a specific construction task."""
    clean_code = task_code.strip().upper()
    with get_db_connection() as conn:
        row = conn.execute(
            "SELECT * FROM construction_tasks WHERE lower(task_code) = lower(?);",
            (clean_code,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail=f"Task '{clean_code}' was not found.")
        proj_row = conn.execute(
            "SELECT * FROM projects WHERE lower(project_code) = lower(?);",
            (row["project_code"],),
        ).fetchone()
        if proj_row is None or not is_project_accessible(proj_row, current_user):
            raise HTTPException(
                status_code=403,
                detail="Access denied: task belongs to an unassigned or private project.",
            )
        history_rows = conn.execute(
            """
            SELECT id, entity_type, entity_code, project_code,
                   planned_progress_pct, actual_progress_pct, actual_duration_days,
                   status, notes, recorded_by, recorded_by_username, recorded_at,
                   COALESCE(NULLIF(update_date, ''), substr(recorded_at, 1, 10)) AS update_date
            FROM progress_history
            WHERE entity_type = 'task' AND lower(entity_code) = lower(?)
            ORDER BY COALESCE(NULLIF(update_date, ''), substr(recorded_at, 1, 10)) DESC, id DESC
            LIMIT ?;
            """,
            (clean_code, limit),
        ).fetchall()

    return {
        "status": "success",
        "server_time": get_server_time_payload(),
        "task_code": row["task_code"],
        "project_code": row["project_code"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "count": len(history_rows),
        "history": [dict(r) for r in history_rows],
    }


@router.get("/analytics")
def get_analytics(current_user: dict = Depends(get_current_user)):
    """Return aggregated live SQLite metrics, ML/CV/weather telemetry, and CSV benchmarks."""
    return get_platform_analytics_summary(current_user)


@router.get("/audit-logs")
def list_audit_logs(
    limit: int = Query(default=30, ge=1, le=200),
    offset: int = Query(default=0, ge=0, le=5000),
    current_user: dict = Depends(require_roles("administrator", "project_manager")),
):
    """Retrieve recent platform audit trail records (scoped to PM's activity & projects)."""
    role = current_user["role"]
    assigned = {c.upper() for c in current_user.get("assigned_projects", [])}

    with get_db_connection() as conn:
        if role == "administrator":
            total = conn.execute("SELECT COUNT(*) AS cnt FROM audit_logs;").fetchone()["cnt"]
            rows = conn.execute(
                """
                SELECT id, actor_user_id, actor_username, actor_role, action, entity_type, entity_id, details, created_at
                FROM audit_logs
                ORDER BY id DESC
                LIMIT ? OFFSET ?;
                """,
                (limit, offset),
            ).fetchall()
        else:
            all_rows = conn.execute(
                """
                SELECT id, actor_user_id, actor_username, actor_role, action, entity_type, entity_id, details, created_at
                FROM audit_logs
                ORDER BY id DESC
                LIMIT 300;
                """
            ).fetchall()
            filtered = [
                r for r in all_rows
                if (r["actor_user_id"] is not None and int(r["actor_user_id"]) == int(current_user["id"]))
                or (r["entity_type"] == "project" and str(r["entity_id"]).upper() in assigned)
            ]
            total = len(filtered)
            rows = filtered[offset : offset + limit]

    return {
        "status": "success",
        "server_time": get_server_time_payload(),
        "total": int(total),
        "count": len(rows),
        "logs": [dict(r) for r in rows],
    }
