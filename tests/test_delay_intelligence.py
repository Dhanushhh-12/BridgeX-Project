"""
tests/test_delay_intelligence.py - Tests for Explainable Delay Prediction Engine.

Covers:
  - Single-scenario & project-linked /api/v1/predictions/explain
  - Real XGBoost inference + SHAP feature attribution + stage dependency trace
  - Graceful weather fallback when Open-Meteo is unavailable
  - Honest reporting of unsupported binary delay probability
  - RBAC-scoped /api/v1/predictions/workspace-insights across Admin, PM, and Viewer
  - 503 handling when ML model is unavailable
"""

import secrets
from fastapi.testclient import TestClient
import pytest

import backend.api.api as api_mod
from backend.db.database import ensure_database_initialized, reset_db_init_cache
from backend.services.auth_service import create_user_account

client = TestClient(api_mod.app)


@pytest.fixture(autouse=True)
def isolated_delay_db(monkeypatch, tmp_path):
    db_file = tmp_path / "test_delay_intelligence.db"
    monkeypatch.setenv("BRIDGEX_DB_PATH", str(db_file))
    monkeypatch.setenv("BRIDGEX_JWT_SECRET", secrets.token_urlsafe(48))
    reset_db_init_cache()
    ensure_database_initialized(str(db_file))
    yield db_file
    reset_db_init_cache()


def _login_headers(identifier: str, password: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/login",
        json={"identifier": identifier, "password": password},
    )
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _create_user(username: str, role: str, assigned_projects: list[str] | None = None) -> str:
    password = "DelayTest99!"
    create_user_account(
        username=username,
        email=f"{username}@example.org",
        full_name=f"{username} User",
        password=password,
        role=role,
        assigned_projects=assigned_projects or [],
        is_active=True,
    )
    return password


def test_explain_prediction_with_weather_and_dependencies(monkeypatch):
    pw = _create_user("delay_admin", "administrator")
    headers = _login_headers("delay_admin", pw)

    monkeypatch.setattr(
        "backend.services.delay_intelligence_service.get_rainfall_forecast",
        lambda latitude, longitude, days=7: (
            ["2026-12-12", "2026-12-13", "2026-12-14"],
            [12.0, 8.5, 0.0],
        ),
    )

    resp = client.post(
        "/api/v1/predictions/explain",
        headers=headers,
        json={
            "task_type": "Concrete Pouring",
            "contractor": "Titan Infrastructure",
            "planned_duration": 10,
            "crew_size": 10,
            "material_cost": 115000.0,
            "weather_risk": 5,
            "complexity_level": 8,
            "project_code": "BX-DEMO-002",
            "include_weather": True,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "success"
    assert body["original_planned_duration"] == 10
    assert isinstance(body["predicted_actual_duration"], (int, float))
    assert body["delay_probability_supported"] is False
    assert body["delay_probability_pct"] is None
    assert body["delay_risk_level"] in ("Low", "Medium", "High")
    assert body["weather_context"]["status"] == "available"
    assert body["weather_context"]["rainy_days_count"] == 2
    assert body["main_reason"]["title"]
    assert isinstance(body["contributing_factors"], list)
    assert len(body["shap_drivers"]) == 7
    assert body["expected_consequences"]["downstream_tasks"]
    assert any(
        d["task_code"] == "TSK-0005"
        for d in body["expected_consequences"]["downstream_tasks"]
    )
    assert len(body["recommended_actions"]) >= 1


def test_explain_prediction_weather_offline_graceful_fallback(monkeypatch):
    pw = _create_user("delay_viewer", "viewer")
    headers = _login_headers("delay_viewer", pw)

    def _fail_weather(*args, **kwargs):
        raise RuntimeError("Upstream timeout")

    monkeypatch.setattr(
        "backend.services.delay_intelligence_service.get_rainfall_forecast",
        _fail_weather,
    )

    resp = client.post(
        "/api/v1/predictions/explain",
        headers=headers,
        json={
            "task_type": "Excavation",
            "contractor": "Apex Builders",
            "planned_duration": 9,
            "crew_size": 15,
            "material_cost": 59161.84,
            "weather_risk": 2,
            "complexity_level": 5,
            "project_code": "BX-DEMO-001",
            "include_weather": True,
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["weather_context"]["status"] == "offline"
    assert body["predicted_actual_duration"] > 0


def test_workspace_insights_rbac_scoping(monkeypatch):
    pw_pm = _create_user("delay_pm", "project_manager", assigned_projects=["BX-DEMO-001"])
    headers_pm = _login_headers("delay_pm", pw_pm)

    monkeypatch.setattr(
        "backend.services.delay_intelligence_service.get_rainfall_forecast",
        lambda latitude, longitude, days=7: (["2026-12-12"], [0.0]),
    )

    resp = client.get("/api/v1/predictions/workspace-insights", headers=headers_pm)
    assert resp.status_code == 200
    body = resp.json()
    assert body["summary"]["total_tasks"] == 3
    assert all(t["project_code"] == "BX-DEMO-001" for t in body["tasks"])

    forbidden = client.get(
        "/api/v1/predictions/workspace-insights?project_code=BX-DEMO-002",
        headers=headers_pm,
    )
    assert forbidden.status_code == 403


def test_explain_returns_503_when_model_unavailable(monkeypatch):
    pw = _create_user("delay_503", "administrator")
    headers = _login_headers("delay_503", pw)
    monkeypatch.setattr(api_mod, "ml_model", None)

    resp = client.post(
        "/api/v1/predictions/explain",
        headers=headers,
        json={
            "task_type": "Excavation",
            "contractor": "Apex Builders",
            "planned_duration": 9,
            "crew_size": 15,
            "material_cost": 59161.84,
            "weather_risk": 2,
            "complexity_level": 5,
        },
    )
    assert resp.status_code == 503
