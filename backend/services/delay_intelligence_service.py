"""
backend/services/delay_intelligence_service.py - Upgraded Explainable Delay Prediction Engine.

Combines the trained XGBoost duration regression model (`models/delay_predictor.pkl`),
per-prediction SHAP TreeExplainer feature attributions, persisted SQLite project/task
dependencies (`projects`, `construction_tasks`), and live Open-Meteo rainfall forecasts
to explain:
  1. WHY a delay may happen (evidence-backed primary & contributing factors)
  2. WHAT WILL HAPPEN next (schedule, downstream task, crew, and progress impacts)
  3. HOW TO PREVENT OR REDUCE it (reason-specific mitigation actions)

Strict integrity rules:
  - Never fabricates causes or claims an uncertain factor is confirmed without data support.
  - Never invents delay probability percentages (XGBRegressor predicts duration in days).
  - Handles missing project records, offline weather, or unavailable SHAP gracefully.
"""

from __future__ import annotations

from collections import Counter
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime, timedelta
import logging
import threading
import time
from typing import Any

import numpy as np

try:
    import pandas as pd
except Exception:  # pragma: no cover - optional pandas fallback
    pd = None

try:
    import shap
except Exception:  # pragma: no cover - optional shap fallback
    shap = None

from backend.db.database import get_db_connection, get_server_time_payload
from backend.services.platform_db_service import is_project_accessible
from config import CONTRACTORS, FEATURES, TASK_TYPES, encode
from predict import predict_duration
from weather import count_rainy_days, get_rainfall_forecast

logger = logging.getLogger("bridgeX.delay_intelligence")

_WEATHER_TTL_SECONDS = 300.0
_WEATHER_CACHE_LOCK = threading.Lock()
_WEATHER_CACHE: dict[tuple[int, float, float, int, float], tuple[float, dict[str, Any]]] = {}

STAGE_ORDER: dict[str, int] = {stage: idx for idx, stage in enumerate(TASK_TYPES)}

WEATHER_SENSITIVE_STAGES = {
    "Site Preparation",
    "Excavation",
    "Foundation Piling",
    "Concrete Pouring",
    "Bridge Decking",
    "Asphalt Paving",
}

HEAVY_EQUIPMENT_STAGES = {
    "Excavation",
    "Foundation Piling",
    "Steel Erection",
    "Bridge Decking",
    "Asphalt Paving",
}

MATERIAL_INTENSIVE_STAGES = {
    "Foundation Piling",
    "Concrete Pouring",
    "Steel Erection",
    "Bridge Decking",
    "Asphalt Paving",
}

FEATURE_LABELS: dict[str, str] = {
    "task_type_code": "Construction Stage Type",
    "contractor_code": "Assigned Contractor Profile",
    "planned_duration": "Planned Duration Scope",
    "crew_size": "Allocated Crew Size",
    "material_cost": "Material Cost Scale",
    "weather_risk": "Site Weather Risk Score",
    "complexity_level": "Engineering Complexity",
}

_EXPLAINER_CACHE: dict[int, Any] = {}


def _get_tree_explainer(model: Any) -> Any | None:
    """Return a cached SHAP TreeExplainer for the loaded XGBoost model, or None if unavailable."""
    if model is None or shap is None:
        return None
    cache_key = id(model)
    if cache_key in _EXPLAINER_CACHE:
        return _EXPLAINER_CACHE[cache_key]
    try:
        explainer = shap.TreeExplainer(model)
        _EXPLAINER_CACHE[cache_key] = explainer
        return explainer
    except Exception as exc:
        logger.debug("Unable to initialize SHAP TreeExplainer: %s", exc)
        return None


def compute_single_prediction_shap(
    model: Any,
    *,
    task_type: str,
    contractor: str,
    planned_duration: int,
    crew_size: int,
    material_cost: float,
    weather_risk: int,
    complexity_level: int,
) -> tuple[float | None, list[dict[str, Any]], dict[str, float]]:
    """Compute per-feature SHAP values (in days) for one prediction input."""
    task_type_code = encode(task_type, TASK_TYPES)
    contractor_code = encode(contractor, CONTRACTORS)

    input_row = {
        "task_type_code": task_type_code,
        "contractor_code": contractor_code,
        "planned_duration": planned_duration,
        "crew_size": crew_size,
        "material_cost": float(material_cost),
        "weather_risk": weather_risk,
        "complexity_level": complexity_level,
    }
    display_values = {
        "task_type_code": task_type,
        "contractor_code": contractor,
        "planned_duration": f"{planned_duration} days",
        "crew_size": f"{crew_size} workers",
        "material_cost": f"${material_cost:,.0f}",
        "weather_risk": f"{weather_risk} / 5",
        "complexity_level": f"{complexity_level} / 10",
    }

    explainer = _get_tree_explainer(model)
    if explainer is None:
        return None, [], {}

    try:
        if pd is not None:
            X_input = pd.DataFrame([input_row])[FEATURES]
        else:
            X_input = np.array([[float(input_row[col]) for col in FEATURES]], dtype=float)

        raw_shap = explainer.shap_values(X_input)
        arr = np.asarray(raw_shap, dtype=float)
        if arr.ndim == 2:
            row_vals = arr[0]
        elif arr.ndim == 1:
            row_vals = arr
        else:
            return None, [], {}

        base_raw = getattr(explainer, "expected_value", None)
        if isinstance(base_raw, (list, tuple, np.ndarray)):
            base_days = round(float(np.asarray(base_raw).ravel()[0]), 2)
        elif base_raw is not None:
            base_days = round(float(base_raw), 2)
        else:
            base_days = None

        shap_map = {feat: round(float(val), 2) for feat, val in zip(FEATURES, row_vals)}
        drivers = [
            {
                "feature": feat,
                "label": FEATURE_LABELS.get(feat, feat),
                "input_value": display_values[feat],
                "shap_days": shap_map[feat],
                "direction": (
                    "increases_duration"
                    if shap_map[feat] > 0.05
                    else "reduces_duration" if shap_map[feat] < -0.05 else "neutral"
                ),
            }
            for feat in FEATURES
        ]
        drivers.sort(key=lambda item: abs(item["shap_days"]), reverse=True)
        return base_days, drivers, shap_map
    except Exception as exc:
        logger.debug("Single-row SHAP computation failed safely: %s", exc)
        return None, [], {}


def _load_project_and_dependencies(
    *,
    project_code: str | None,
    task_code: str | None,
    task_type: str,
) -> dict[str, Any]:
    """Load real project metadata, task state, and stage dependencies from SQLite."""
    empty_context: dict[str, Any] = {
        "project": None,
        "task": None,
        "upstream_incomplete_tasks": [],
        "downstream_dependent_tasks": [],
    }
    if not project_code and not task_code:
        return empty_context

    with get_db_connection() as conn:
        resolved_project_code = project_code.strip().upper() if project_code else None
        task_row = None

        if task_code:
            task_row = conn.execute(
                "SELECT * FROM construction_tasks WHERE lower(task_code) = lower(?);",
                (task_code.strip(),),
            ).fetchone()
            if task_row is not None and not resolved_project_code:
                resolved_project_code = str(task_row["project_code"]).upper()

        project_row = None
        if resolved_project_code:
            project_row = conn.execute(
                "SELECT * FROM projects WHERE lower(project_code) = lower(?);",
                (resolved_project_code,),
            ).fetchone()

        if project_row is None:
            return empty_context

        all_project_tasks = conn.execute(
            """
            SELECT task_code, task_name, category, contractor, planned_duration_days,
                   actual_duration_days, planned_progress_pct, actual_progress_pct, status
            FROM construction_tasks
            WHERE lower(project_code) = lower(?)
            ORDER BY id ASC;
            """,
            (project_row["project_code"],),
        ).fetchall()

        current_stage_idx = STAGE_ORDER.get(task_type, 0)
        upstream_incomplete: list[dict[str, Any]] = []
        downstream_tasks: list[dict[str, Any]] = []

        for row in all_project_tasks:
            if task_row is not None and row["task_code"] == task_row["task_code"]:
                continue
            other_stage_idx = STAGE_ORDER.get(row["category"], -1)
            item = {
                "task_code": row["task_code"],
                "task_name": row["task_name"],
                "category": row["category"],
                "contractor": row["contractor"],
                "status": row["status"],
                "planned_duration_days": int(row["planned_duration_days"]),
                "actual_progress_pct": float(row["actual_progress_pct"]),
            }
            if 0 <= other_stage_idx < current_stage_idx:
                if row["status"] != "Completed" or float(row["actual_progress_pct"]) < 100.0:
                    upstream_incomplete.append(item)
            elif other_stage_idx > current_stage_idx:
                downstream_tasks.append(item)

        return {
            "project": {
                "project_code": project_row["project_code"],
                "name": project_row["name"],
                "status": project_row["status"],
                "location": project_row["location"],
                "corridor": project_row["corridor"],
                "latitude": (
                    float(project_row["latitude"])
                    if project_row["latitude"] is not None
                    else None
                ),
                "longitude": (
                    float(project_row["longitude"])
                    if project_row["longitude"] is not None
                    else None
                ),
                "planned_progress_pct": float(project_row["planned_progress_pct"]),
                "actual_progress_pct": float(project_row["actual_progress_pct"]),
                "start_date": project_row["start_date"],
                "expected_completion": project_row["expected_completion"],
            },
            "task": (
                {
                    "task_code": task_row["task_code"],
                    "task_name": task_row["task_name"],
                    "status": task_row["status"],
                    "planned_progress_pct": float(task_row["planned_progress_pct"]),
                    "actual_progress_pct": float(task_row["actual_progress_pct"]),
                    "actual_duration_days": (
                        float(task_row["actual_duration_days"])
                        if task_row["actual_duration_days"] is not None
                        else None
                    ),
                }
                if task_row is not None
                else None
            ),
            "upstream_incomplete_tasks": upstream_incomplete,
            "downstream_dependent_tasks": downstream_tasks,
        }


def fetch_weather_summary_safe(
    latitude: float | None,
    longitude: float | None,
    *,
    days: int = 7,
    threshold_mm: float = 5.0,
) -> dict[str, Any]:
    """Best-effort live Open-Meteo weather summary with short TTL cache that never fails predictions."""
    if latitude is None or longitude is None:
        return {
            "status": "no_coordinates",
            "rainy_days_count": None,
            "total_rainfall_mm": None,
            "forecast_days": days,
            "rain_threshold_mm": threshold_mm,
            "note": "No project coordinates linked for live rainfall lookup.",
        }

    fn_id = id(get_rainfall_forecast)
    cache_key = (fn_id, round(float(latitude), 4), round(float(longitude), 4), int(days), float(threshold_mm))
    now_mono = time.monotonic()
    with _WEATHER_CACHE_LOCK:
        cached_entry = _WEATHER_CACHE.get(cache_key)
        if cached_entry is not None:
            expires_at, cached_payload = cached_entry
            if expires_at > now_mono:
                return dict(cached_payload)

    try:
        dates, rainfall_amounts = get_rainfall_forecast(
            latitude=latitude,
            longitude=longitude,
            days=days,
        )
        rainy_days = count_rainy_days(rainfall_amounts, threshold_mm=threshold_mm)
        total_rain = round(sum(rainfall_amounts), 2)
        result = {
            "status": "available",
            "rainy_days_count": rainy_days,
            "total_rainfall_mm": total_rain,
            "forecast_days": len(dates),
            "rain_threshold_mm": threshold_mm,
            "note": (
                f"{rainy_days} rainy day(s) (>= {threshold_mm:g} mm) and "
                f"{total_rain:.1f} mm total rainfall forecast over the next {len(dates)} days."
            ),
        }
        with _WEATHER_CACHE_LOCK:
            _WEATHER_CACHE[cache_key] = (time.monotonic() + _WEATHER_TTL_SECONDS, result)
        return result
    except Exception:
        offline_result = {
            "status": "offline",
            "rainy_days_count": None,
            "total_rainfall_mm": None,
            "forecast_days": days,
            "rain_threshold_mm": threshold_mm,
            "note": "Live weather feed is temporarily offline; evaluation relies on task weather risk score.",
        }
        with _WEATHER_CACHE_LOCK:
            _WEATHER_CACHE[cache_key] = (time.monotonic() + 30.0, offline_result)
        return offline_result


def _compute_delay_risk_level(
    *,
    expected_delay_days: float,
    planned_duration: int,
    weather_risk: int,
    task_type: str,
    weather_summary: dict[str, Any],
    upstream_incomplete_count: int,
    task_status: str | None,
) -> str:
    """Classify overall delay risk cleanly from predicted overrun, weather, and dependency state."""
    delay_ratio = expected_delay_days / max(1, planned_duration)
    live_rainy_days = weather_summary.get("rainy_days_count") or 0

    if (
        expected_delay_days >= 3.0
        or (expected_delay_days > 0.5 and delay_ratio >= 0.25)
        or (
            expected_delay_days >= 1.5
            and (live_rainy_days >= 3 or (upstream_incomplete_count >= 1 and task_status == "Delayed"))
        )
    ):
        return "High"

    if (
        expected_delay_days > 0.5
        or delay_ratio >= 0.08
        or (weather_risk >= 4 and task_type in WEATHER_SENSITIVE_STAGES)
        or (upstream_incomplete_count > 0 and expected_delay_days > 0)
        or task_status == "Delayed"
    ):
        return "Medium"

    return "Low"


def _analyze_delay_reasons(
    *,
    task_type: str,
    contractor: str,
    planned_duration: int,
    predicted_duration: float,
    expected_delay_days: float,
    crew_size: int,
    material_cost: float,
    weather_risk: int,
    complexity_level: int,
    shap_map: dict[str, float],
    weather_summary: dict[str, Any],
    context: dict[str, Any],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Identify evidence-backed primary delay reason and clearly labeled contributing factors."""
    candidates: list[dict[str, Any]] = []
    upstream = context.get("upstream_incomplete_tasks", [])
    task_rec = context.get("task")
    project_rec = context.get("project")

    weather_shap = shap_map.get("weather_risk", 0.0)
    complexity_shap = shap_map.get("complexity_level", 0.0)
    crew_shap = shap_map.get("crew_size", 0.0)
    cost_shap = shap_map.get("material_cost", 0.0)
    contractor_shap = shap_map.get("contractor_code", 0.0)
    live_rainy = weather_summary.get("rainy_days_count")
    live_rain_mm = weather_summary.get("total_rainfall_mm")

    # 1. Heavy rainfall / unfavorable weather conditions
    if weather_risk >= 3 or weather_shap >= 0.25 or (isinstance(live_rainy, int) and live_rainy > 0):
        ev_parts = [f"Weather risk input is {weather_risk}/5 on {task_type}."]
        if weather_shap > 0.05:
            ev_parts.append(f"Model feature impact adds +{weather_shap:.2f} days to duration.")
        if isinstance(live_rainy, int) and live_rainy > 0 and live_rain_mm is not None:
            ev_parts.append(
                f"Live 7-day forecast indicates {live_rainy} rainy day(s) ({live_rain_mm:.1f} mm total)."
            )
        outdoor_flag = task_type in WEATHER_SENSITIVE_STAGES
        if outdoor_flag:
            ev_parts.append(f"{task_type} is an outdoor weather-exposed stage.")

        sev = "high" if (weather_risk >= 4 or (live_rainy or 0) >= 3 or weather_shap >= 1.0) else "medium"
        candidates.append(
            {
                "id": "weather_risk",
                "title": (
                    "Heavy rainfall or unfavorable weather conditions"
                    if (weather_risk >= 4 or (live_rainy or 0) >= 2)
                    else "Elevated site weather exposure"
                ),
                "category": "Weather",
                "confidence": "supported_by_data",
                "severity": sev,
                "impact_days": weather_shap if weather_shap > 0 else None,
                "score": max(weather_shap, 0.0) + (0.9 if (live_rainy or 0) >= 2 else 0.3 if weather_risk >= 4 else 0.0),
                "evidence": " ".join(ev_parts),
            }
        )

    # 2. Dependencies on incomplete previous tasks
    if upstream:
        names = ", ".join(f"{t['task_code']} ({t['category']}: {t['status']})" for t in upstream[:3])
        extra = f" (+{len(upstream) - 3} more)" if len(upstream) > 3 else ""
        candidates.append(
            {
                "id": "upstream_dependencies",
                "title": "Dependencies on incomplete previous tasks",
                "category": "Dependencies",
                "confidence": "supported_by_data",
                "severity": "high" if any(t["status"] == "Delayed" for t in upstream) else "medium",
                "impact_days": None,
                "score": 1.35 if any(t["status"] == "Delayed" for t in upstream) else 0.95,
                "evidence": f"{len(upstream)} earlier-stage task(s) remain incomplete: {names}{extra}.",
            }
        )

    # 3. Engineering complexity / planning & scheduling strain
    if complexity_level >= 7 or complexity_shap >= 0.25 or (
        expected_delay_days >= 2.0 and (expected_delay_days / max(1, planned_duration)) >= 0.2
    ):
        ev_parts = [f"Engineering complexity is {complexity_level}/10."]
        if complexity_shap > 0.05:
            ev_parts.append(f"Complexity pushes predicted duration up by +{complexity_shap:.2f} days.")
        if expected_delay_days > 0:
            overrun_pct = (expected_delay_days / max(1, planned_duration)) * 100.0
            ev_parts.append(
                f"Predicted {predicted_duration:.1f}d exceeds the {planned_duration}d planned schedule by +{expected_delay_days:.1f}d ({overrun_pct:.0f}%)."
            )
        candidates.append(
            {
                "id": "planning_complexity",
                "title": (
                    "High structural complexity and tight schedule baseline"
                    if complexity_level >= 7
                    else "Tight planned schedule relative to predicted duration"
                ),
                "category": "Planning & Scheduling",
                "confidence": "supported_by_data",
                "severity": "high" if complexity_level >= 8 or complexity_shap >= 0.8 else "medium",
                "impact_days": complexity_shap if complexity_shap > 0 else None,
                "score": max(complexity_shap, 0.0) + (0.6 if complexity_level >= 8 else 0.25),
                "evidence": " ".join(ev_parts),
            }
        )

    # 4. Workforce / labour allocation & productivity
    lag_pct = (
        task_rec["planned_progress_pct"] - task_rec["actual_progress_pct"]
        if task_rec is not None
        else (
            project_rec["planned_progress_pct"] - project_rec["actual_progress_pct"]
            if project_rec is not None
            else 0.0
        )
    )
    under_crewed = crew_shap >= 0.20 or (complexity_level >= 6 and crew_size <= 12) or (planned_duration >= 15 and crew_size <= 10)
    if under_crewed or lag_pct >= 5.0:
        supported = crew_shap >= 0.20 or lag_pct >= 5.0
        ev_parts = [f"Assigned crew size is {crew_size} worker(s) at complexity {complexity_level}/10."]
        if crew_shap > 0.05:
            ev_parts.append(f"Crew size feature increases predicted duration by +{crew_shap:.2f} days.")
        if lag_pct >= 5.0:
            ev_parts.append(f"Recorded actual progress lags planned progress by {lag_pct:.1f} percentage points.")
        if not supported:
            ev_parts.append("Workforce capacity or field productivity pressure may contribute to slippage.")
        candidates.append(
            {
                "id": "workforce_productivity",
                "title": (
                    "Labour capacity or low construction productivity"
                    if lag_pct >= 5.0
                    else "Workforce allocation pressure"
                ),
                "category": "Workforce",
                "confidence": "supported_by_data" if supported else "possible_contributing_factor",
                "severity": "high" if lag_pct >= 12.0 or crew_shap >= 0.6 else "medium",
                "impact_days": crew_shap if crew_shap > 0 else None,
                "score": max(crew_shap, 0.0) + (0.7 if lag_pct >= 5.0 else 0.25),
                "evidence": " ".join(ev_parts),
            }
        )

    # 5. Contractor execution profile
    if contractor_shap >= 0.25:
        candidates.append(
            {
                "id": "contractor_profile",
                "title": "Contractor historical execution variance",
                "category": "Site Management",
                "confidence": "supported_by_data",
                "severity": "medium" if contractor_shap < 0.8 else "high",
                "impact_days": contractor_shap,
                "score": contractor_shap,
                "evidence": f"Historical contractor profile for {contractor} adds +{contractor_shap:.2f} days in the duration model.",
            }
        )

    # 6. Material supply / delivery / budget exposure (marked cleanly as possible factor unless cost SHAP drives overrun)
    if (
        expected_delay_days > 0.5
        and (
            cost_shap >= 0.25
            or (task_type in MATERIAL_INTENSIVE_STAGES and material_cost >= 75000.0)
        )
    ):
        candidates.append(
            {
                "id": "material_logistics",
                "title": "Material delivery, supply scale, or budget constraint exposure",
                "category": "Materials & Logistics",
                "confidence": "supported_by_data" if cost_shap >= 0.25 else "possible_contributing_factor",
                "severity": "medium",
                "impact_days": cost_shap if cost_shap > 0 else None,
                "score": max(cost_shap, 0.0) + 0.25,
                "evidence": (
                    f"{task_type} carries ${material_cost:,.0f} material scope"
                    + (f" (+{cost_shap:.2f} days model impact)." if cost_shap > 0.05 else "; large material procurement or transport lead times can amplify delays if unbuffered.")
                ),
            }
        )

    # 7. Equipment / machinery readiness (only raised as possible factor for heavy machinery stages with predicted delay)
    if expected_delay_days >= 1.5 and task_type in HEAVY_EQUIPMENT_STAGES:
        candidates.append(
            {
                "id": "equipment_readiness",
                "title": "Heavy equipment availability or machinery downtime risk",
                "category": "Equipment",
                "confidence": "possible_contributing_factor",
                "severity": "low" if expected_delay_days < 3.0 else "medium",
                "impact_days": None,
                "score": 0.15,
                "evidence": f"{task_type} relies on heavy plant/machinery; telemetry does not directly measure equipment health, so downtime is flagged only as a possible factor.",
            }
        )

    candidates.sort(key=lambda item: (item["confidence"] == "supported_by_data", item["score"]), reverse=True)

    cleaned = [
        {k: v for k, v in item.items() if k != "score"}
        for item in candidates
    ]

    if expected_delay_days <= 0.0 and not any(c["confidence"] == "supported_by_data" and c["severity"] == "high" for c in cleaned):
        main_reason = {
            "id": "on_schedule",
            "title": "Predicted completion within or ahead of planned schedule",
            "category": "Schedule Alignment",
            "confidence": "supported_by_data",
            "severity": "low",
            "impact_days": expected_delay_days,
            "evidence": (
                f"Model predicts {predicted_duration:.1f} days against a {planned_duration}-day plan "
                f"({expected_delay_days:+.1f} days variance) under current crew ({crew_size}) and weather risk ({weather_risk}/5)."
            ),
        }
        contributing = cleaned[:4]
    elif cleaned:
        main_reason = cleaned[0]
        contributing = cleaned[1:6]
    else:
        main_reason = {
            "id": "baseline_variance",
            "title": "Historical stage duration variance above baseline plan",
            "category": "Planning & Scheduling",
            "confidence": "supported_by_data",
            "severity": "medium",
            "impact_days": expected_delay_days,
            "evidence": (
                f"Predicted duration ({predicted_duration:.1f}d) exceeds planned {planned_duration}d "
                f"by +{expected_delay_days:.1f}d based on combined stage baseline patterns."
            ),
        }
        contributing = []

    return main_reason, contributing


def _analyze_delay_impacts(
    *,
    task_type: str,
    planned_duration: int,
    predicted_duration: float,
    expected_delay_days: float,
    crew_size: int,
    material_cost: float,
    context: dict[str, Any],
) -> dict[str, Any]:
    """Derive grounded schedule, downstream dependency, cost/resource, and progress consequences."""
    downstream = context.get("downstream_dependent_tasks", [])
    project_rec = context.get("project")
    task_rec = context.get("task")

    overrun_days = max(0.0, expected_delay_days)
    overrun_pct = round((overrun_days / max(1, planned_duration)) * 100.0, 1)
    extra_worker_days = round(overrun_days * crew_size)
    consequences: list[str] = []

    if overrun_days > 0:
        if project_rec and project_rec.get("expected_completion"):
            completion_impact = (
                f"Project completion target ({project_rec['expected_completion']}) for "
                f"{project_rec['name']} may be pushed back by up to ~{overrun_days:.1f} days "
                f"unless downstream float absorbs the slip."
            )
            try:
                dt = datetime.strptime(project_rec["expected_completion"], "%Y-%m-%d")
                shifted = (dt + timedelta(days=round(overrun_days))).strftime("%Y-%m-%d")
                completion_impact += f" Unmitigated target date shifts toward {shifted}."
            except ValueError:
                pass
        else:
            completion_impact = (
                f"Task completion slips +{overrun_days:.1f} days ({overrun_pct:.0f}% longer than "
                f"the {planned_duration}-day plan), threatening downstream handover milestones."
            )
        consequences.append(completion_impact)

        if downstream:
            dep_labels = ", ".join(
                f"{d['task_code']} ({d['category']})" for d in downstream[:3]
            )
            more = f" and {len(downstream) - 3} more" if len(downstream) > 3 else ""
            consequences.append(
                f"{len(downstream)} downstream task(s) in {project_rec['project_code']} may be delayed: {dep_labels}{more}."
            )
        else:
            remaining_idx = STAGE_ORDER.get(task_type, 0)
            later_stages = TASK_TYPES[remaining_idx + 1 : remaining_idx + 3]
            if later_stages:
                consequences.append(
                    f"Following construction stages ({', '.join(later_stages)}) may face delayed start readiness."
                )

        cost_impact = (
            f"Extended {overrun_days:.1f}-day execution across {crew_size} workers creates "
            f"~{extra_worker_days} additional worker-days of labour/equipment standby exposure "
            f"on a ${material_cost:,.0f} material scope."
        )
        consequences.append(cost_impact)

        if task_rec:
            gap = task_rec["planned_progress_pct"] - task_rec["actual_progress_pct"]
            progress_impact = (
                f"Task progress is currently {task_rec['actual_progress_pct']:.0f}% vs "
                f"{task_rec['planned_progress_pct']:.0f}% planned ({gap:+.1f}% variance); "
                f"additional overrun further slows weighted project progress."
            )
        elif project_rec:
            progress_impact = (
                f"Project {project_rec['project_code']} overall progress "
                f"({project_rec['actual_progress_pct']:.1f}% actual vs {project_rec['planned_progress_pct']:.1f}% planned) "
                f"risks slipping further behind baseline."
            )
        else:
            progress_impact = (
                f"Weighted schedule efficiency drops by ~{overrun_pct:.0f}% on this activity if duration reaches {predicted_duration:.1f} days."
            )
        consequences.append(progress_impact)
    else:
        completion_impact = (
            f"Task is projected to finish within the {planned_duration}-day plan "
            f"({predicted_duration:.1f}d predicted), protecting current project milestones."
        )
        cost_impact = (
            f"No schedule-driven labour overtime expected across the {crew_size}-worker crew "
            f"under current inputs."
        )
        progress_impact = (
            "Supports planned project progress trajectory and preserves schedule buffer for subsequent stages."
        )
        consequences.append(completion_impact)
        if downstream:
            consequences.append(
                f"Keeps {len(downstream)} downstream task(s) in {project_rec['project_code']} on schedule for handoff."
            )

    return {
        "summary": consequences[0],
        "project_completion_impact": completion_impact,
        "cost_and_resource_impact": cost_impact,
        "progress_impact": progress_impact,
        "downstream_tasks": downstream,
        "consequence_items": consequences,
    }


def _generate_preventive_actions(
    *,
    task_type: str,
    expected_delay_days: float,
    reasons: list[dict[str, Any]],
    context: dict[str, Any],
) -> list[dict[str, str]]:
    """Map identified delay causes to practical, reason-specific preventive recommendations."""
    actions: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    upstream = context.get("upstream_incomplete_tasks", [])

    action_catalog = {
        "weather_risk": {
            "priority": "High",
            "category": "Weather Mitigation",
            "action": (
                f"Reschedule weather-exposed {task_type} pours/lifts outside forecasted rain windows "
                f"and deploy protective tarps, site drainage pumps, or temporary enclosures."
            ),
            "rationale": "Reduces rainfall halt hours and protects surface/concrete quality.",
        },
        "upstream_dependencies": {
            "priority": "High",
            "category": "Critical-Path Dependencies",
            "action": (
                f"Prioritize completion of preceding incomplete task(s) "
                f"({', '.join(t['task_code'] for t in upstream[:2]) or 'earlier stages'}) "
                f"with parallel handoff inspections before mobilizing full {task_type} crews."
            ),
            "rationale": "Prevents idle waiting time and cascading milestone slippage.",
        },
        "workforce_productivity": {
            "priority": "High" if expected_delay_days >= 2.5 else "Medium",
            "category": "Workforce Planning",
            "action": (
                "Allocate additional skilled crew capacity or stagger shift handovers on critical-path "
                "work fronts while tightening daily output targets."
            ),
            "rationale": "Directly compresses cycle duration when crew size or progress lags behind plan.",
        },
        "planning_complexity": {
            "priority": "Medium",
            "category": "Schedule & Scope Control",
            "action": (
                f"Break {task_type} into sub-milestones with pre-staged engineering sign-offs, "
                f"shop-drawing checks, and buffer protection around high-complexity steps."
            ),
            "rationale": "Limits rework and coordination bottlenecks on complex structural packages.",
        },
        "contractor_profile": {
            "priority": "Medium",
            "category": "Site Supervision",
            "action": (
                "Establish daily contractor progress check-ins and pre-clear site access, inspection "
                "requests, and subcontractor coordination 48 hours ahead."
            ),
            "rationale": "Addresses historical duration variance through proactive site governance.",
        },
        "material_logistics": {
            "priority": "Medium",
            "category": "Supply & Procurement",
            "action": (
                "Verify supplier lead times now, confirm backup vendor capacity for critical materials, "
                "and schedule staggered off-peak deliveries."
            ),
            "rationale": "Prevents material stockouts and transport bottlenecks on high-cost stages.",
        },
        "equipment_readiness": {
            "priority": "Medium",
            "category": "Equipment Maintenance",
            "action": (
                f"Complete pre-shift preventive maintenance checks and maintain standby backup plant "
                f"for critical {task_type} machinery."
            ),
            "rationale": "Reduces unplanned mechanical downtime on equipment-dependent tasks.",
        },
    }

    for reason in reasons:
        rid = reason["id"]
        if rid in action_catalog and rid not in seen_ids:
            seen_ids.add(rid)
            actions.append({**action_catalog[rid], "target_factor": reason["title"]})

    if expected_delay_days > 0 and not actions:
        actions.append(
            {
                "priority": "Medium",
                "category": "Schedule Control",
                "action": f"Add daily milestone tracking and pre-stage materials/crew for {task_type} to recover +{expected_delay_days:.1f}d projected variance.",
                "rationale": "Helps keep predicted duration closer to the baseline schedule.",
                "target_factor": "Baseline schedule variance",
            }
        )
    elif not actions:
        actions.append(
            {
                "priority": "Low",
                "category": "Preventive Monitoring",
                "action": f"Maintain current crew cadence on {task_type} and prepare pre-handoff checks for subsequent stages.",
                "rationale": "Task is currently projected within planned duration.",
                "target_factor": "Schedule alignment",
            }
        )

    return actions


def build_delay_intelligence_result(
    *,
    model: Any,
    task_type: str,
    contractor: str,
    planned_duration: int,
    crew_size: int,
    material_cost: float,
    weather_risk: int,
    complexity_level: int,
    task_name: str | None = None,
    project_code: str | None = None,
    task_code: str | None = None,
    include_weather: bool = True,
    weather_cache: dict[tuple[float, float], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Run full XGBoost duration prediction + SHAP + reason + impact + recommendation pipeline."""
    predicted_days = predict_duration(
        model=model,
        task_type=task_type,
        contractor=contractor,
        planned_duration=planned_duration,
        crew_size=crew_size,
        material_cost=material_cost,
        weather_risk=weather_risk,
        complexity_level=complexity_level,
    )
    expected_delay_days = round(predicted_days - planned_duration, 1)

    base_days, shap_drivers, shap_map = compute_single_prediction_shap(
        model,
        task_type=task_type,
        contractor=contractor,
        planned_duration=planned_duration,
        crew_size=crew_size,
        material_cost=material_cost,
        weather_risk=weather_risk,
        complexity_level=complexity_level,
    )

    context = _load_project_and_dependencies(
        project_code=project_code,
        task_code=task_code,
        task_type=task_type,
    )

    project_rec = context.get("project")
    task_rec = context.get("task")

    if include_weather and project_rec:
        lat = project_rec.get("latitude")
        lon = project_rec.get("longitude")
        if lat is not None and lon is not None:
            coord_key = (round(float(lat), 4), round(float(lon), 4))
            if weather_cache is not None and coord_key in weather_cache:
                weather_summary = weather_cache[coord_key]
            else:
                weather_summary = fetch_weather_summary_safe(lat, lon)
                if weather_cache is not None:
                    weather_cache[coord_key] = weather_summary
        else:
            weather_summary = fetch_weather_summary_safe(None, None)
    else:
        weather_summary = {
            "status": "not_linked" if not project_rec else "skipped",
            "rainy_days_count": None,
            "total_rainfall_mm": None,
            "forecast_days": 7,
            "rain_threshold_mm": 5.0,
            "note": (
                "Link a project with coordinates to include live rainfall telemetry."
                if not project_rec
                else "Live weather check skipped."
            ),
        }

    risk_level = _compute_delay_risk_level(
        expected_delay_days=expected_delay_days,
        planned_duration=planned_duration,
        weather_risk=weather_risk,
        task_type=task_type,
        weather_summary=weather_summary,
        upstream_incomplete_count=len(context.get("upstream_incomplete_tasks", [])),
        task_status=task_rec.get("status") if task_rec else None,
    )

    main_reason, contributing_factors = _analyze_delay_reasons(
        task_type=task_type,
        contractor=contractor,
        planned_duration=planned_duration,
        predicted_duration=predicted_days,
        expected_delay_days=expected_delay_days,
        crew_size=crew_size,
        material_cost=material_cost,
        weather_risk=weather_risk,
        complexity_level=complexity_level,
        shap_map=shap_map,
        weather_summary=weather_summary,
        context=context,
    )

    all_reasons = [main_reason, *contributing_factors] if main_reason["id"] != "on_schedule" else contributing_factors
    impacts = _analyze_delay_impacts(
        task_type=task_type,
        planned_duration=planned_duration,
        predicted_duration=predicted_days,
        expected_delay_days=expected_delay_days,
        crew_size=crew_size,
        material_cost=material_cost,
        context=context,
    )
    recommendations = _generate_preventive_actions(
        task_type=task_type,
        expected_delay_days=expected_delay_days,
        reasons=all_reasons,
        context=context,
    )

    resolved_name = (
        (task_name or "").strip()
        or (task_rec["task_name"] if task_rec else "")
        or f"{task_type} — {contractor}"
    )

    return {
        "status": "success",
        "task_code": task_rec["task_code"] if task_rec else task_code,
        "task_name": resolved_name,
        "project_code": project_rec["project_code"] if project_rec else project_code,
        "project_name": project_rec["name"] if project_rec else None,
        "task_type": task_type,
        "contractor": contractor,
        "task_status": task_rec["status"] if task_rec else None,
        "crew_size": crew_size,
        "material_cost": material_cost,
        "weather_risk": weather_risk,
        "complexity_level": complexity_level,
        "original_planned_duration": planned_duration,
        "predicted_actual_duration": predicted_days,
        "expected_delay_days": expected_delay_days,
        "is_delay_predicted": expected_delay_days > 0,
        "delay_probability_supported": False,
        "delay_probability_pct": None,
        "delay_probability_note": "Regression model estimates duration in days; calibrated delay probability is not generated.",
        "delay_risk_level": risk_level,
        "units": "days",
        "shap_baseline_days": base_days,
        "shap_drivers": shap_drivers,
        "weather_context": weather_summary,
        "main_reason": main_reason,
        "contributing_factors": contributing_factors,
        "expected_consequences": impacts,
        "recommended_actions": recommendations,
    }


def evaluate_workspace_tasks_delays(
    *,
    model: Any,
    current_user: dict[str, Any],
    project_code: str | None = None,
    include_weather: bool = True,
) -> dict[str, Any]:
    """Score accessible SQLite construction tasks with full delay explanations and aggregate summary."""
    with get_db_connection() as conn:
        proj_rows = conn.execute("SELECT * FROM projects ORDER BY id ASC;").fetchall()
        accessible_codes = {
            r["project_code"].lower() for r in proj_rows if is_project_accessible(r, current_user)
        }
        query = """
            SELECT t.*, p.name AS project_name, p.latitude AS proj_lat, p.longitude AS proj_lon
            FROM construction_tasks t
            INNER JOIN projects p ON lower(p.project_code) = lower(t.project_code)
            WHERE 1=1
        """
        params: list[Any] = []
        if project_code and project_code.lower() != "all":
            query += " AND lower(t.project_code) = lower(?)"
            params.append(project_code.strip())
        query += " ORDER BY t.id ASC;"
        all_rows = conn.execute(query, tuple(params)).fetchall()
        rows = [r for r in all_rows if r["project_code"].lower() in accessible_codes]

    weather_cache: dict[tuple[float, float], dict[str, Any]] = {}
    if include_weather and rows:
        unique_coords: list[tuple[float, float]] = []
        seen_coords: set[tuple[float, float]] = set()
        for row in rows:
            lat = row["proj_lat"]
            lon = row["proj_lon"]
            if lat is not None and lon is not None:
                ck = (round(float(lat), 4), round(float(lon), 4))
                if ck not in seen_coords:
                    seen_coords.add(ck)
                    unique_coords.append(ck)

        if len(unique_coords) == 1:
            ck = unique_coords[0]
            weather_cache[ck] = fetch_weather_summary_safe(ck[0], ck[1])
        elif len(unique_coords) > 1:
            executor = ThreadPoolExecutor(max_workers=min(6, len(unique_coords)))
            try:
                future_map = {
                    executor.submit(fetch_weather_summary_safe, ck[0], ck[1]): ck
                    for ck in unique_coords
                }
                done, not_done = wait(list(future_map.keys()), timeout=4.8)
                for fut in done:
                    ck = future_map[fut]
                    try:
                        weather_cache[ck] = fut.result()
                    except Exception:
                        weather_cache[ck] = {
                            "status": "offline",
                            "rainy_days_count": None,
                            "total_rainfall_mm": None,
                            "forecast_days": 7,
                            "rain_threshold_mm": 5.0,
                            "note": "Live weather feed is temporarily offline; evaluation relies on task weather risk score.",
                        }
                for fut in not_done:
                    ck = future_map[fut]
                    fut.cancel()
                    weather_cache[ck] = {
                        "status": "offline",
                        "rainy_days_count": None,
                        "total_rainfall_mm": None,
                        "forecast_days": 7,
                        "rain_threshold_mm": 5.0,
                        "note": "Live weather feed timed out; evaluation relies on task weather risk score.",
                    }
            finally:
                executor.shutdown(wait=False, cancel_futures=True)

    task_results: list[dict[str, Any]] = []
    reason_counter: Counter[str] = Counter()

    for row in rows:
        item = build_delay_intelligence_result(
            model=model,
            task_type=row["category"],
            contractor=row["contractor"],
            planned_duration=int(row["planned_duration_days"]),
            crew_size=int(row["crew_size"]),
            material_cost=float(row["material_cost"]),
            weather_risk=int(row["weather_risk"]),
            complexity_level=int(row["complexity_level"]),
            task_name=row["task_name"],
            project_code=row["project_code"],
            task_code=row["task_code"],
            include_weather=include_weather,
            weather_cache=weather_cache,
        )
        item["planned_progress_pct"] = float(row["planned_progress_pct"])
        item["actual_progress_pct"] = float(row["actual_progress_pct"])
        task_results.append(item)
        if item["expected_delay_days"] > 0 and item["main_reason"]["id"] != "on_schedule":
            reason_counter[item["main_reason"]["category"]] += 1

    delayed_items = [t for t in task_results if t["expected_delay_days"] > 0]
    high_count = sum(1 for t in task_results if t["delay_risk_level"] == "High")
    medium_count = sum(1 for t in task_results if t["delay_risk_level"] == "Medium")
    low_count = sum(1 for t in task_results if t["delay_risk_level"] == "Low")
    total_delay_days = round(sum(max(0.0, t["expected_delay_days"]) for t in task_results), 1)
    avg_delay = round(total_delay_days / len(delayed_items), 1) if delayed_items else 0.0
    weather_flagged = sum(
        1
        for t in task_results
        if (t["weather_context"].get("rainy_days_count") or 0) > 0
        or t["main_reason"].get("category") == "Weather"
    )

    server_time = get_server_time_payload()
    return {
        "status": "success",
        "evaluated_at": server_time["iso_8601"],
        "server_time": server_time,
        "summary": {
            "total_tasks": len(task_results),
            "delayed_tasks_count": len(delayed_items),
            "high_risk_count": high_count,
            "medium_risk_count": medium_count,
            "low_risk_count": low_count,
            "total_expected_delay_days": total_delay_days,
            "avg_expected_delay_days": avg_delay,
            "weather_flagged_tasks": weather_flagged,
        },
        "top_delay_reasons": [
            {"category": cat, "count": cnt}
            for cat, cnt in reason_counter.most_common()
        ],
        "tasks": task_results,
    }
