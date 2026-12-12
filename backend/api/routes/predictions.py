"""
backend/api/routes/predictions.py - Upgraded Explainable Delay Prediction API.

Provides:
  - POST /api/v1/predictions/explain            : Single-task/scenario ML duration forecast +
                                                  SHAP attribution, weather risk, dependency
                                                  impact, and preventive actions.
  - GET  /api/v1/predictions/workspace-insights : RBAC-scoped portfolio task delay audit across
                                                  all saved construction tasks.
"""

import logging
import sys
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

from backend.api.deps import get_current_user
from backend.db.database import get_db_connection, get_server_time_payload
from backend.services.assistant_service import ask_assistant
from backend.services.delay_intelligence_service import (
    build_delay_intelligence_result,
    evaluate_workspace_tasks_delays,
)
from backend.services.platform_db_service import is_project_accessible, record_ml_prediction
from config import CONTRACTORS, TASK_TYPES

logger = logging.getLogger("bridgeX.predictions_api")

router = APIRouter(prefix="/api/v1/predictions", tags=["Delay Intelligence"])


def _get_loaded_ml_model() -> Any | None:
    """Resolve the loaded ML model from backend.api.api cleanly (respects test monkeypatches)."""
    api_mod = sys.modules.get("backend.api.api")
    if api_mod is not None:
        return getattr(api_mod, "ml_model", None)
    return None


class ExplainPredictionRequest(BaseModel):
    """Validated input schema for explainable task delay analysis."""

    task_type: str = Field(..., min_length=1, max_length=80)
    contractor: str = Field(..., min_length=1, max_length=100)
    planned_duration: int = Field(..., ge=1, le=365)
    crew_size: int = Field(..., ge=1, le=500)
    material_cost: float = Field(..., ge=100.0, le=10000000.0, allow_inf_nan=False)
    weather_risk: int = Field(..., ge=1, le=5)
    complexity_level: int = Field(..., ge=1, le=10)
    task_name: str | None = Field(default=None, max_length=140)
    project_code: str | None = Field(default=None, max_length=40)
    task_code: str | None = Field(default=None, max_length=40)
    include_weather: bool = Field(default=True)
    include_ai_brief: bool = Field(default=False)

    @field_validator(
        "planned_duration",
        "crew_size",
        "material_cost",
        "weather_risk",
        "complexity_level",
        mode="before",
    )
    @classmethod
    def reject_booleans_for_numbers(cls, value):
        if isinstance(value, bool):
            raise ValueError("Boolean values (true/false) are not valid numeric inputs.")
        return value

    @field_validator("task_type")
    @classmethod
    def validate_task_type(cls, value: str) -> str:
        cleaned = value.strip()
        if cleaned not in TASK_TYPES:
            raise ValueError(f"Unknown task_type '{cleaned}'. Expected one of: {TASK_TYPES}")
        return cleaned

    @field_validator("contractor")
    @classmethod
    def validate_contractor(cls, value: str) -> str:
        cleaned = value.strip()
        if cleaned not in CONTRACTORS:
            raise ValueError(f"Unknown contractor '{cleaned}'. Expected one of: {CONTRACTORS}")
        return cleaned


def _enforce_project_scope(project_code: str | None, current_user: dict[str, Any]) -> None:
    if not project_code or project_code.lower() == "all":
        return
    clean_code = project_code.strip().upper()
    if current_user.get("role") == "project_manager":
        assigned = {str(c).upper() for c in current_user.get("assigned_projects", [])}
        if clean_code not in assigned:
            raise HTTPException(
                status_code=403,
                detail="You do not have access to this project's prediction scope.",
            )
    elif current_user.get("role") == "viewer":
        with get_db_connection() as conn:
            proj_row = conn.execute(
                "SELECT * FROM projects WHERE lower(project_code) = lower(?);",
                (clean_code,),
            ).fetchone()
        if proj_row is not None and not is_project_accessible(proj_row, current_user):
            raise HTTPException(
                status_code=403,
                detail="You do not have access to this project's prediction scope.",
            )


@router.post("/explain")
async def explain_task_delay(
    request: ExplainPredictionRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
):
    """Run XGBoost duration prediction paired with SHAP, weather, dependency, and action analysis."""
    _enforce_project_scope(request.project_code, current_user)

    model = _get_loaded_ml_model()
    if model is None:
        raise HTTPException(
            status_code=503,
            detail="Trained prediction model is currently unavailable.",
        )

    try:
        result = await run_in_threadpool(
            build_delay_intelligence_result,
            model=model,
            task_type=request.task_type,
            contractor=request.contractor,
            planned_duration=request.planned_duration,
            crew_size=request.crew_size,
            material_cost=request.material_cost,
            weather_risk=request.weather_risk,
            complexity_level=request.complexity_level,
            task_name=request.task_name,
            project_code=request.project_code,
            task_code=request.task_code,
            include_weather=request.include_weather,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Explainable prediction failed cleanly.")
        raise HTTPException(
            status_code=500,
            detail="Failed to generate delay intelligence analysis.",
        ) from exc

    record_ml_prediction(
        task_type=request.task_type,
        contractor=request.contractor,
        planned_duration=request.planned_duration,
        crew_size=request.crew_size,
        material_cost=request.material_cost,
        weather_risk=request.weather_risk,
        complexity_level=request.complexity_level,
        predicted_duration_days=result["predicted_actual_duration"],
        project_code=result.get("project_code"),
        requested_by=current_user.get("id"),
    )

    ai_brief: str | None = None
    ai_brief_status = "not_requested"
    if request.include_ai_brief:
        try:
            prompt = (
                f"Provide 2 concise practical mitigation tips for {result['task_type']} "
                f"(planned {result['original_planned_duration']}d, predicted {result['predicted_actual_duration']}d, "
                f"risk {result['delay_risk_level']}). Main driver: {result['main_reason']['title']}. "
                f"Do not invent percentages or unprovided metrics."
            )
            ai_res = await run_in_threadpool(ask_assistant, prompt)
            ai_brief = str(ai_res.get("response", "")).strip() or None
            ai_brief_status = "available" if ai_brief else "unavailable"
        except Exception:
            ai_brief_status = "unavailable"

    result["ai_advisory_brief"] = ai_brief
    result["ai_brief_status"] = ai_brief_status
    result["server_time"] = get_server_time_payload()
    return result


@router.get("/workspace-insights")
async def workspace_delay_insights(
    project_code: str | None = Query(default=None, max_length=40),
    include_weather: bool = Query(default=True),
    current_user: dict[str, Any] = Depends(get_current_user),
):
    """Evaluate all accessible construction tasks with full delay reasons, impacts, and actions."""
    _enforce_project_scope(project_code, current_user)

    model = _get_loaded_ml_model()
    if model is None:
        raise HTTPException(
            status_code=503,
            detail="Trained prediction model is currently unavailable.",
        )

    try:
        return await run_in_threadpool(
            evaluate_workspace_tasks_delays,
            model=model,
            current_user=current_user,
            project_code=project_code,
            include_weather=include_weather,
        )
    except Exception as exc:
        logger.exception("Workspace delay insights evaluation failed.")
        raise HTTPException(
            status_code=500,
            detail="Unable to evaluate workspace task delay intelligence.",
        ) from exc
