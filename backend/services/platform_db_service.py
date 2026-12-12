"""
backend/services/platform_db_service.py - Step 14.17: Centralized SQLite telemetry,
audit logging, task/progress queries, and platform analytics aggregation service.
"""

from collections import defaultdict
import csv
import os
import sqlite3
from typing import Any

from backend.db.database import get_db_connection, get_server_time_payload, utc_now_iso
from config import DATASET_PATH


def record_audit_event(
    *,
    action: str,
    entity_type: str,
    entity_id: str,
    details: str = "",
    actor_user: dict[str, Any] | None = None,
) -> None:
    """Record a non-sensitive audit entry safely without exposing passwords or tokens."""
    try:
        with get_db_connection() as conn:
            conn.execute(
                """
                INSERT INTO audit_logs (
                    actor_user_id, actor_username, actor_role,
                    action, entity_type, entity_id, details, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    actor_user["id"] if actor_user else None,
                    actor_user["username"] if actor_user else "anonymous",
                    actor_user["role"] if actor_user else "public",
                    action,
                    entity_type,
                    entity_id,
                    details[:400],
                    utc_now_iso(),
                ),
            )
    except Exception:
        # Telemetry/audit failures never break primary API responses
        pass


def record_ml_prediction(
    *,
    task_type: str,
    contractor: str,
    planned_duration: int,
    crew_size: int,
    material_cost: float,
    weather_risk: int,
    complexity_level: int,
    predicted_duration_days: float,
    project_code: str | None = None,
    requested_by: int | None = None,
) -> None:
    """Persist a completed ML duration inference record cleanly into SQLite."""
    try:
        with get_db_connection() as conn:
            valid_project = None
            if project_code:
                row = conn.execute(
                    "SELECT project_code FROM projects WHERE lower(project_code) = lower(?);",
                    (project_code.strip(),),
                ).fetchone()
                if row is not None:
                    valid_project = row["project_code"]

            conn.execute(
                """
                INSERT INTO ml_predictions (
                    project_code, requested_by, task_type, contractor,
                    planned_duration, crew_size, material_cost,
                    weather_risk, complexity_level, predicted_duration_days, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    valid_project,
                    requested_by,
                    task_type,
                    contractor,
                    int(planned_duration),
                    int(crew_size),
                    float(material_cost),
                    int(weather_risk),
                    int(complexity_level),
                    float(predicted_duration_days),
                    utc_now_iso(),
                ),
            )
    except Exception:
        pass


def record_weather_observation(
    *,
    latitude: float,
    longitude: float,
    forecast_days: int,
    threshold_mm: float,
    rainy_days_count: int,
    total_rainfall_mm: float,
    project_code: str | None = None,
) -> None:
    """Persist a live Open-Meteo weather query strictly labeled as 'forecast'."""
    try:
        with get_db_connection() as conn:
            conn.execute(
                """
                INSERT INTO weather_observations (
                    project_code, latitude, longitude, forecast_days, threshold_mm,
                    rainy_days_count, total_rainfall_mm, record_kind, source, fetched_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'forecast', 'Open-Meteo', ?);
                """,
                (
                    project_code,
                    float(latitude),
                    float(longitude),
                    int(forecast_days),
                    float(threshold_mm),
                    int(rainy_days_count),
                    float(total_rainfall_mm),
                    utc_now_iso(),
                ),
            )
    except Exception:
        pass


def record_cv_analysis(
    *,
    result_id: str,
    analysis_kind: str,
    project_code: str | None,
    model_name: str,
    image_diff_score_pct: float | None,
    semantic_change_pct: float | None,
    detected_classes_count: int,
    csv_report_path: str | None = None,
    html_report_path: str | None = None,
    mask_path: str | None = None,
    created_by: int | None = None,
) -> None:
    """Persist computer vision inspection metadata without fabricating completion percentages."""
    try:
        with get_db_connection() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO cv_analyses (
                    result_id, analysis_kind, project_code, model_name,
                    image_diff_score_pct, semantic_change_pct, detected_classes_count,
                    csv_report_path, html_report_path, mask_path,
                    verification_status, created_by, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending engineer review', ?, ?);
                """,
                (
                    result_id,
                    analysis_kind,
                    project_code,
                    model_name,
                    image_diff_score_pct,
                    semantic_change_pct,
                    int(detected_classes_count),
                    csv_report_path,
                    html_report_path,
                    mask_path,
                    created_by,
                    utc_now_iso(),
                ),
            )
    except Exception:
        pass


def record_generated_report(
    *,
    report_type: str,
    export_format: str,
    project_id: str,
    row_count: int,
    generated_by: int | None = None,
) -> None:
    """Persist report generation history cleanly into SQLite."""
    try:
        with get_db_connection() as conn:
            conn.execute(
                """
                INSERT INTO generated_reports (
                    report_type, export_format, project_id, row_count, generated_by, created_at
                ) VALUES (?, ?, ?, ?, ?, ?);
                """,
                (report_type, export_format, project_id, int(row_count), generated_by, utc_now_iso()),
            )
    except Exception:
        pass


def serialize_task(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "task_code": row["task_code"],
        "project_code": row["project_code"],
        "project_name": row["project_name"] if "project_name" in row.keys() else row["project_code"],
        "task_name": row["task_name"],
        "category": row["category"],
        "contractor": row["contractor"],
        "planned_duration_days": int(row["planned_duration_days"]),
        "actual_duration_days": (
            float(row["actual_duration_days"]) if row["actual_duration_days"] is not None else None
        ),
        "planned_progress_pct": float(row["planned_progress_pct"]),
        "actual_progress_pct": float(row["actual_progress_pct"]),
        "status": row["status"],
        "crew_size": int(row["crew_size"]),
        "material_cost": float(row["material_cost"]),
        "weather_risk": int(row["weather_risk"]),
        "complexity_level": int(row["complexity_level"]),
        "reporting_period": row["reporting_period"],
        "is_demo_reference": bool(row["is_demo_reference"]),
        "created_at": row["created_at"] if "created_at" in row.keys() else row["updated_at"],
        "updated_at": row["updated_at"],
    }


def is_project_accessible(proj_row: sqlite3.Row, current_user: dict[str, Any]) -> bool:
    """Enforce consistent project-level RBAC and user ownership scoping."""
    role = str(current_user.get("role", "viewer")).lower()
    if role == "administrator":
        return True

    proj_code = str(proj_row["project_code"]).upper()
    assigned = {str(c).strip().upper() for c in current_user.get("assigned_projects", []) if str(c).strip()}
    if role == "project_manager":
        return proj_code in assigned

    keys = set(proj_row.keys())
    is_demo = bool(proj_row["is_demo_reference"]) if "is_demo_reference" in keys else False
    owner_id = proj_row["owner_user_id"] if "owner_user_id" in keys else None
    user_id = current_user.get("id")
    is_owner = owner_id is not None and user_id is not None and int(owner_id) == int(user_id)
    return is_demo or is_owner or (proj_code in assigned)


def record_progress_snapshot(
    conn: sqlite3.Connection,
    *,
    entity_type: str,
    entity_code: str,
    project_code: str,
    planned_progress_pct: float,
    actual_progress_pct: float,
    actual_duration_days: float | None,
    status: str,
    notes: str = "",
    actor_user: dict[str, Any] | None = None,
    recorded_at: str | None = None,
    update_date: str | None = None,
) -> None:
    """Append an immutable progress snapshot without overwriting historical records."""
    resolved_recorded_at = recorded_at or utc_now_iso()
    resolved_update_date = (update_date or "").strip() or get_server_time_payload()["server_date"]
    conn.execute(
        """
        INSERT INTO progress_history (
            entity_type, entity_code, project_code,
            planned_progress_pct, actual_progress_pct, actual_duration_days,
            status, notes, recorded_by, recorded_by_username, recorded_at, update_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        (
            entity_type,
            entity_code.strip().upper(),
            project_code.strip().upper(),
            float(planned_progress_pct),
            float(actual_progress_pct),
            float(actual_duration_days) if actual_duration_days is not None else None,
            status,
            notes[:400],
            actor_user["id"] if actor_user else None,
            actor_user["username"] if actor_user else "system",
            resolved_recorded_at,
            resolved_update_date,
        ),
    )


def _compute_csv_aggregates() -> dict[str, Any]:
    """Read real contractor & stage aggregates from data/construction_tasks.csv."""
    if not os.path.exists(DATASET_PATH):
        return {"total_csv_rows": 0, "contractors": [], "stages": []}

    contractor_stats: dict[str, dict[str, float]] = defaultdict(
        lambda: {"count": 0, "planned": 0.0, "actual": 0.0, "cost": 0.0}
    )
    stage_stats: dict[str, dict[str, float]] = defaultdict(
        lambda: {"count": 0, "planned": 0.0, "actual": 0.0}
    )
    total = 0

    with open(DATASET_PATH, "r", encoding="utf-8", newline="") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            total += 1
            c_name = row.get("contractor", "Unknown")
            t_type = row.get("task_type", "Unknown")
            p_dur = float(row.get("planned_duration", 0) or 0)
            a_dur = float(row.get("actual_duration", 0) or 0)
            m_cost = float(row.get("material_cost", 0) or 0)

            contractor_stats[c_name]["count"] += 1
            contractor_stats[c_name]["planned"] += p_dur
            contractor_stats[c_name]["actual"] += a_dur
            contractor_stats[c_name]["cost"] += m_cost

            stage_stats[t_type]["count"] += 1
            stage_stats[t_type]["planned"] += p_dur
            stage_stats[t_type]["actual"] += a_dur

    contractors_out = [
        {
            "contractor": name,
            "task_count": int(st["count"]),
            "mean_planned_days": round(st["planned"] / max(1, st["count"]), 2),
            "mean_actual_days": round(st["actual"] / max(1, st["count"]), 2),
            "mean_overrun_days": round((st["actual"] - st["planned"]) / max(1, st["count"]), 2),
            "mean_material_cost": round(st["cost"] / max(1, st["count"]), 2),
        }
        for name, st in sorted(contractor_stats.items())
    ]

    stages_out = [
        {
            "stage": name,
            "record_count": int(st["count"]),
            "mean_planned_days": round(st["planned"] / max(1, st["count"]), 2),
            "mean_actual_days": round(st["actual"] / max(1, st["count"]), 2),
        }
        for name, st in stage_stats.items()
    ]

    return {
        "total_csv_rows": total,
        "contractors": contractors_out,
        "stages": stages_out,
    }


PROGRESS_FORMULA_DOC = (
    "Planned-duration-weighted average across linked construction_tasks "
    "(sum(task_progress_pct * planned_duration_days) / sum(planned_duration_days)), "
    "falling back to stored project progress when a project has 0 linked tasks."
)


def compute_project_task_rollup(
    proj_row: sqlite3.Row,
    proj_tasks: list[sqlite3.Row],
) -> dict[str, Any]:
    """Calculate consistent planned/actual progress from linked SQLite tasks."""
    if proj_tasks:
        total_weight = sum(max(1, int(t["planned_duration_days"])) for t in proj_tasks)
        calc_actual = round(
            sum(
                float(t["actual_progress_pct"]) * max(1, int(t["planned_duration_days"]))
                for t in proj_tasks
            )
            / total_weight,
            1,
        )
        calc_planned = round(
            sum(
                float(t["planned_progress_pct"]) * max(1, int(t["planned_duration_days"]))
                for t in proj_tasks
            )
            / total_weight,
            1,
        )
        formula = "duration_weighted_tasks"
    else:
        calc_actual = round(float(proj_row["actual_progress_pct"]), 1)
        calc_planned = round(float(proj_row["planned_progress_pct"]), 1)
        formula = "stored_project_field"

    return {
        "calculated_planned_pct": calc_planned,
        "calculated_actual_pct": calc_actual,
        "progress_formula": formula,
        "task_count": len(proj_tasks),
        "completed_tasks": sum(1 for t in proj_tasks if t["status"] == "Completed"),
        "delayed_tasks": sum(1 for t in proj_tasks if t["status"] == "Delayed"),
    }


def recalculate_project_progress_in_db(
    conn: sqlite3.Connection,
    project_code: str,
    actor_user_id: int | None = None,
    actor_user: dict[str, Any] | None = None,
    notes: str = "Recalculated from linked task progress update",
    update_date: str | None = None,
) -> None:
    """Keep parent project planned/actual progress synced with its persisted tasks."""
    proj_row = conn.execute(
        "SELECT * FROM projects WHERE lower(project_code) = lower(?);",
        (project_code.strip(),),
    ).fetchone()
    if proj_row is None:
        return
    task_rows = conn.execute(
        "SELECT * FROM construction_tasks WHERE lower(project_code) = lower(?);",
        (project_code.strip(),),
    ).fetchall()
    if not task_rows:
        return

    rollup = compute_project_task_rollup(proj_row, task_rows)
    now = utc_now_iso()
    conn.execute(
        """
        UPDATE projects
        SET planned_progress_pct = ?, actual_progress_pct = ?, updated_by = ?, updated_at = ?
        WHERE id = ?;
        """,
        (
            rollup["calculated_planned_pct"],
            rollup["calculated_actual_pct"],
            actor_user["id"] if actor_user else actor_user_id,
            now,
            proj_row["id"],
        ),
    )
    record_progress_snapshot(
        conn,
        entity_type="project",
        entity_code=proj_row["project_code"],
        project_code=proj_row["project_code"],
        planned_progress_pct=rollup["calculated_planned_pct"],
        actual_progress_pct=rollup["calculated_actual_pct"],
        actual_duration_days=None,
        status=proj_row["status"],
        notes=notes,
        actor_user=actor_user,
        recorded_at=now,
        update_date=update_date,
    )


def get_platform_analytics_summary(current_user: dict[str, Any]) -> dict[str, Any]:
    """Combine live SQLite counts, rollups, activity events, and CSV aggregates."""
    role = current_user["role"]
    user_id = current_user.get("id")
    assigned = {c.upper() for c in current_user.get("assigned_projects", [])}

    with get_db_connection() as conn:
        all_proj_rows = conn.execute("SELECT * FROM projects ORDER BY id ASC;").fetchall()
        proj_rows = [r for r in all_proj_rows if is_project_accessible(r, current_user)]

        project_codes = [r["project_code"] for r in proj_rows]
        proj_code_set = {c.upper() for c in project_codes}

        all_task_rows = conn.execute("SELECT * FROM construction_tasks ORDER BY id ASC;").fetchall()
        task_rows = [r for r in all_task_rows if r["project_code"].upper() in proj_code_set]

        all_pred_rows = conn.execute(
            "SELECT id, project_code, requested_by, task_type, contractor, planned_duration, predicted_duration_days, created_at "
            "FROM ml_predictions ORDER BY id DESC LIMIT 100;"
        ).fetchall()
        all_weather_rows = conn.execute(
            "SELECT id, project_code, latitude, longitude, forecast_days, rainy_days_count, total_rainfall_mm, record_kind, source, fetched_at "
            "FROM weather_observations ORDER BY id DESC LIMIT 50;"
        ).fetchall()
        all_report_rows = conn.execute(
            "SELECT id, report_type, export_format, project_id, row_count, generated_by, created_at "
            "FROM generated_reports ORDER BY id DESC LIMIT 100;"
        ).fetchall()
        all_cv_rows = conn.execute(
            "SELECT result_id, analysis_kind, project_code, created_by, image_diff_score_pct, semantic_change_pct, verification_status, created_at "
            "FROM cv_analyses ORDER BY id DESC LIMIT 100;"
        ).fetchall()
        all_audit_rows = conn.execute(
            "SELECT id, actor_user_id, actor_username, actor_role, action, entity_type, entity_id, details, created_at "
            "FROM audit_logs ORDER BY id DESC LIMIT 50;"
        ).fetchall()

        if role == "administrator":
            pred_rows = all_pred_rows[:12]
            weather_rows = all_weather_rows[:12]
            report_rows = all_report_rows[:12]
            recent_cv = all_cv_rows[:12]
            audit_rows = all_audit_rows[:15]
            pred_count = conn.execute("SELECT COUNT(*) AS cnt FROM ml_predictions;").fetchone()["cnt"]
            weather_count = conn.execute("SELECT COUNT(*) AS cnt FROM weather_observations;").fetchone()["cnt"]
            cv_count = conn.execute("SELECT COUNT(*) AS cnt FROM cv_analyses;").fetchone()["cnt"]
            report_count = conn.execute("SELECT COUNT(*) AS cnt FROM generated_reports;").fetchone()["cnt"]
        else:
            def _is_scoped_row(proj_code: str | None, owner_id: int | None) -> bool:
                if owner_id is not None and user_id is not None and int(owner_id) == int(user_id):
                    return True
                if role == "project_manager":
                    return bool(proj_code and proj_code.upper() in proj_code_set)
                return owner_id is None and (not proj_code or proj_code.upper() in proj_code_set)

            scoped_preds = [
                r for r in all_pred_rows
                if _is_scoped_row(r["project_code"], r["requested_by"])
            ]
            scoped_cvs = [
                r for r in all_cv_rows
                if _is_scoped_row(r["project_code"], r["created_by"])
            ]
            scoped_reports = [
                r for r in all_report_rows
                if _is_scoped_row(None if r["project_id"] == "ALL" else r["project_id"], r["generated_by"])
            ]
            scoped_weather = [
                r for r in all_weather_rows
                if not r["project_code"] or r["project_code"].upper() in proj_code_set
            ]
            scoped_audits = [
                r for r in all_audit_rows
                if (r["actor_user_id"] is not None and user_id is not None and int(r["actor_user_id"]) == int(user_id))
                or (r["entity_type"] == "project" and str(r["entity_id"]).upper() in proj_code_set)
            ]

            pred_rows = scoped_preds[:12]
            weather_rows = scoped_weather[:12]
            report_rows = scoped_reports[:12]
            recent_cv = scoped_cvs[:12]
            audit_rows = scoped_audits[:15] if role == "project_manager" else []

            pred_count = len(scoped_preds)
            weather_count = len(scoped_weather)
            cv_count = len(scoped_cvs)
            report_count = len(scoped_reports)

    tasks_by_project: dict[str, list[sqlite3.Row]] = defaultdict(list)
    for t in task_rows:
        tasks_by_project[t["project_code"].upper()].append(t)

    projects_summary: list[dict[str, Any]] = []
    for proj in proj_rows:
        code_upper = proj["project_code"].upper()
        proj_tasks = tasks_by_project.get(code_upper, [])
        rollup = compute_project_task_rollup(proj, proj_tasks)
        first_task = proj_tasks[0] if proj_tasks else None
        period_counts: dict[str, int] = defaultdict(int)
        for t in proj_tasks:
            period_counts[str(t["reporting_period"])] += 1
        dominant_period = (
            max(period_counts.items(), key=lambda kv: kv[1])[0]
            if period_counts
            else "30d"
        )
        proj_keys = set(proj.keys())
        projects_summary.append(
            {
                "id": int(proj["id"]),
                "project_code": proj["project_code"],
                "name": proj["name"],
                "project_type": proj["project_type"],
                "location": proj["location"],
                "corridor": proj["corridor"],
                "status": proj["status"],
                "planned_progress_pct": float(proj["planned_progress_pct"]),
                "actual_progress_pct": float(proj["actual_progress_pct"]),
                "calculated_planned_pct": rollup["calculated_planned_pct"],
                "calculated_actual_pct": rollup["calculated_actual_pct"],
                "progress_formula": rollup["progress_formula"],
                "task_count": rollup["task_count"],
                "completed_tasks": rollup["completed_tasks"],
                "delayed_tasks": rollup["delayed_tasks"],
                "reporting_period": dominant_period,
                "latitude": float(proj["latitude"]) if "latitude" in proj_keys and proj["latitude"] is not None else None,
                "longitude": float(proj["longitude"]) if "longitude" in proj_keys and proj["longitude"] is not None else None,
                "start_date": proj["start_date"] if "start_date" in proj_keys else "",
                "expected_completion": proj["expected_completion"] if "expected_completion" in proj_keys else "",
                "is_demo_reference": bool(proj["is_demo_reference"]),
                "updated_at": proj["updated_at"],
                "benchmark_task": (
                    {
                        "task_type": first_task["category"],
                        "contractor": first_task["contractor"],
                        "planned_duration": int(first_task["planned_duration_days"]),
                        "crew_size": int(first_task["crew_size"]),
                        "material_cost": float(first_task["material_cost"]),
                        "weather_risk": int(first_task["weather_risk"]),
                        "complexity_level": int(first_task["complexity_level"]),
                    }
                    if first_task is not None
                    else None
                ),
            }
        )

    total_proj = len(proj_rows)
    active_proj = sum(1 for r in proj_rows if r["status"] == "Active")
    at_risk_proj = sum(1 for r in proj_rows if r["status"] == "At Risk")
    completed_proj = sum(1 for r in proj_rows if r["status"] == "Completed")
    avg_progress = (
        round(sum(p["calculated_actual_pct"] for p in projects_summary) / total_proj, 1)
        if total_proj > 0
        else None
    )

    total_tasks = len(task_rows)
    completed_tasks = sum(1 for t in task_rows if t["status"] == "Completed")
    delayed_tasks = sum(1 for t in task_rows if t["status"] == "Delayed")
    in_progress_tasks = sum(1 for t in task_rows if t["status"] == "In Progress")

    activity_events: list[dict[str, Any]] = []
    for row in audit_rows:
        activity_events.append(
            {
                "id": f"audit-{row['id']}",
                "project_code": row["entity_id"] if row["entity_type"] in {"project", "construction_task"} else None,
                "title": f"{row['entity_type'].replace('_', ' ').title()}: {row['entity_id']}",
                "description": f"{row['action']} by {row['actor_username']} ({row['actor_role']}) — {row['details']}",
                "category": "audit",
                "status": "Completed" if "deleted" not in row["action"] else "Recorded",
                "timestamp": row["created_at"],
                "source": "DATABASE DATA",
            }
        )
    for row in pred_rows:
        if role == "project_manager" and row["project_code"] and row["project_code"].upper() not in proj_code_set:
            continue
        activity_events.append(
            {
                "id": f"ml-{row['id']}",
                "project_code": row["project_code"],
                "title": f"ML Duration Run · {row['task_type']}",
                "description": f"{row['contractor']} · Planned {row['planned_duration']}d -> Predicted {float(row['predicted_duration_days']):.1f}d",
                "category": "ml_prediction",
                "status": "Recorded",
                "timestamp": row["created_at"],
                "source": "LIVE API DATA",
            }
        )
    for row in weather_rows:
        if role == "project_manager" and row["project_code"] and row["project_code"].upper() not in proj_code_set:
            continue
        activity_events.append(
            {
                "id": f"weather-{row['id']}",
                "project_code": row["project_code"],
                "title": f"{row['source']} Forecast ({float(row['latitude']):.2f}, {float(row['longitude']):.2f})",
                "description": f"{row['forecast_days']}d window: {row['rainy_days_count']} rainy day(s), {float(row['total_rainfall_mm']):.1f} mm total",
                "category": "weather",
                "status": "Attention" if int(row["rainy_days_count"]) > 0 else "Recorded",
                "timestamp": row["fetched_at"],
                "source": "LIVE API DATA",
            }
        )
    for row in recent_cv:
        if role == "project_manager" and row["project_code"] and row["project_code"].upper() not in proj_code_set:
            continue
        diff_note = (
            f"Diff {row['image_diff_score_pct']}%, Semantic shift {row['semantic_change_pct']}%"
            if row["image_diff_score_pct"] is not None
            else f"Single segmentation ({row['verification_status']})"
        )
        activity_events.append(
            {
                "id": f"cv-{row['result_id']}",
                "project_code": row["project_code"],
                "title": f"CV Analysis · {row['result_id']}",
                "description": diff_note,
                "category": "computer_vision",
                "status": "Recorded",
                "timestamp": row["created_at"],
                "source": "LIVE API DATA",
            }
        )
    for row in report_rows:
        if role == "project_manager" and row["project_id"] != "ALL" and row["project_id"].upper() not in proj_code_set:
            continue
        activity_events.append(
            {
                "id": f"report-{row['id']}",
                "project_code": row["project_id"] if row["project_id"] != "ALL" else None,
                "title": f"Report {row['export_format'].upper()} · {row['report_type']}",
                "description": f"Project scope: {row['project_id']} ({row['row_count']} row(s))",
                "category": "report",
                "status": "Completed",
                "timestamp": row["created_at"],
                "source": "DATABASE DATA",
            }
        )

    activity_events.sort(key=lambda item: str(item["timestamp"]), reverse=True)
    csv_aggs = _compute_csv_aggregates()

    return {
        "status": "success",
        "generated_at": utc_now_iso(),
        "server_time": get_server_time_payload(),
        "progress_formula": PROGRESS_FORMULA_DOC,
        "role": role,
        "scoped_to_assigned": role == "project_manager",
        "database_counts": {
            "projects": total_proj,
            "active_projects": active_proj,
            "at_risk_projects": at_risk_proj,
            "completed_projects": completed_proj,
            "average_project_progress_pct": avg_progress,
            "tasks": total_tasks,
            "completed_tasks": completed_tasks,
            "in_progress_tasks": in_progress_tasks,
            "delayed_tasks": delayed_tasks,
            "ml_predictions_logged": int(pred_count),
            "weather_forecasts_logged": int(weather_count),
            "cv_analyses_logged": int(cv_count),
            "reports_generated": int(report_count),
        },
        "accessible_project_codes": project_codes,
        "projects": projects_summary,
        "recent_activity_events": activity_events[:25],
        "recent_predictions": [dict(r) for r in pred_rows],
        "recent_cv_analyses": [dict(r) for r in recent_cv],
        "recent_audit_logs": [dict(r) for r in audit_rows],
        "csv_dataset": csv_aggs,
    }
