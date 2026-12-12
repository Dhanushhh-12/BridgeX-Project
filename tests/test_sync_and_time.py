"""
tests/test_sync_and_time.py - Verification for synchronized Asia/Kolkata server clock,
global per-service health reporting, immutable progress_history preservation,
user-scoped telemetry isolation, and resilient parallel Delay Intelligence.
"""

from datetime import datetime
import io
import secrets
import time

from fastapi.testclient import TestClient
from PIL import Image
import pytest

import backend.api.api as api_mod
from backend.db.database import ensure_database_initialized, reset_db_init_cache
from backend.services import auth_service

client = TestClient(api_mod.app)


@pytest.fixture(autouse=True)
def isolated_sync_db(monkeypatch, tmp_path):
    db_file = tmp_path / "test_sync_time.db"
    monkeypatch.setenv("BRIDGEX_DB_PATH", str(db_file))
    monkeypatch.setenv("BRIDGEX_JWT_SECRET", secrets.token_urlsafe(48))
    reset_db_init_cache()
    ensure_database_initialized(str(db_file))
    yield db_file
    reset_db_init_cache()


def _create_user_headers(username: str, role: str, assigned_projects=None):
    user = auth_service.create_user_account(
        username=username,
        email=f"{username}@example.org",
        full_name=f"{username} Full",
        password="SyncPassword2026!",
        role=role,
        assigned_projects=assigned_projects or [],
    )
    token, _ = auth_service.create_access_token(user)
    return user, {"Authorization": f"Bearer {token}"}


def test_time_endpoints_return_asia_kolkata_and_no_store_header():
    for path in ("/time", "/api/v1/time"):
        resp = client.get(path)
        assert resp.status_code == 200
        assert "no-store" in resp.headers.get("cache-control", "")
        body = resp.json()
        assert body["status"] == "success"
        assert body["timezone"] == "Asia/Kolkata"
        assert body["utc_offset"] == "+05:30"
        assert body["iso_8601"].endswith("+05:30")
        assert isinstance(body["timestamp_ms"], int)
        parsed = datetime.fromisoformat(body["iso_8601"])
        assert parsed.utcoffset() is not None
        assert parsed.utcoffset().total_seconds() == 5 * 3600 + 30 * 60


def test_health_and_system_info_differentiate_core_and_optional_services(monkeypatch):
    def _fail_weather(*args, **kwargs):
        raise RuntimeError("Upstream Open-Meteo timeout")

    monkeypatch.setattr(api_mod, "get_rainfall_forecast", _fail_weather)
    monkeypatch.setattr(
        api_mod,
        "check_ollama_status",
        lambda timeout_seconds=1.5: {
            "status": "unavailable",
            "available": False,
            "model": "qwen2.5:0.5b",
            "model_available": False,
            "installed_models_count": 0,
            "detail": "Local Ollama offline in test.",
            "checked_at": "2026-12-12T06:00:00+00:00",
        },
    )

    h = client.get("/health")
    assert h.status_code == 200
    hb = h.json()
    assert hb["core_healthy"] is True
    assert hb["database"] == "connected"
    assert hb["server_time"]["timezone"] == "Asia/Kolkata"
    assert hb["computer_vision"] in ("healthy", "degraded", "unavailable")

    sys_resp = client.get("/system-info?probe_weather=true")
    assert sys_resp.status_code == 200
    sb = sys_resp.json()
    assert sb["core_healthy"] is True
    assert sb["backend_status"] == "running"
    assert sb["services"]["database"]["connected"] is True
    assert sb["services"]["weather"]["status"] == "unavailable"
    assert sb["services"]["ollama"]["status"] == "unavailable"
    assert "computer_vision" in sb["services"]
    assert sb["server_time"]["timezone"] == "Asia/Kolkata"


def test_progress_history_is_preserved_across_project_and_task_updates():
    _, admin_h = _create_user_headers("hist_admin", "administrator")

    created = client.post(
        "/api/v1/projects",
        headers=admin_h,
        json={
            "project_code": "BX-HIST-001",
            "name": "History Preservation Bridge",
            "project_type": "Arch Bridge",
            "location": "Hyderabad",
            "planned_progress_pct": 10.0,
            "actual_progress_pct": 10.0,
            "status": "Active",
        },
    )
    assert created.status_code == 201
    created_at = created.json()["project"]["created_at"]

    p1 = client.patch(
        "/api/v1/projects/BX-HIST-001",
        headers=admin_h,
        json={"actual_progress_pct": 35.0},
    )
    assert p1.status_code == 200

    p2 = client.patch(
        "/api/v1/projects/BX-HIST-001",
        headers=admin_h,
        json={"actual_progress_pct": 70.0},
    )
    assert p2.status_code == 200

    task_create = client.post(
        "/api/v1/projects/BX-HIST-001/tasks",
        headers=admin_h,
        json={
            "task_code": "TSK-HIST-01",
            "task_name": "Pier Foundation Piling",
            "category": "Foundation Piling",
            "contractor": "Apex Builders",
            "planned_duration_days": 14,
            "planned_progress_pct": 50.0,
            "actual_progress_pct": 40.0,
            "status": "In Progress",
        },
    )
    assert task_create.status_code == 201

    task_upd = client.patch(
        "/api/v1/tasks/TSK-HIST-01",
        headers=admin_h,
        json={"actual_progress_pct": 60.0},
    )
    assert task_upd.status_code == 200

    proj_hist = client.get("/api/v1/projects/BX-HIST-001/progress/history", headers=admin_h)
    assert proj_hist.status_code == 200
    body = proj_hist.json()
    assert body["project_created_at"] == created_at
    assert body["count"] >= 6
    proj_values = [
        item["actual_progress_pct"]
        for item in body["history"]
        if item["entity_type"] == "project"
    ]
    # All previous progress records remain present in chronological descending order
    assert 10.0 in proj_values
    assert 35.0 in proj_values
    assert 70.0 in proj_values
    assert proj_values[0] == 60.0

    task_hist = client.get("/api/v1/tasks/TSK-HIST-01/history", headers=admin_h)
    assert task_hist.status_code == 200
    task_vals = [h["actual_progress_pct"] for h in task_hist.json()["history"]]
    assert task_vals == [60.0, 40.0]


def test_user_scoped_telemetry_and_cv_analytics_isolation(monkeypatch, tmp_path):
    _, viewer_a_h = _create_user_headers("viewer_alpha", "viewer")
    _, viewer_b_h = _create_user_headers("viewer_beta", "viewer")
    _, admin_h = _create_user_headers("scope_admin", "administrator")

    import numpy as np

    seg_dir = tmp_path / "segmented"
    seg_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(api_mod, "UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setattr(
        api_mod,
        "_get_segformer_bundle",
        lambda: {
            "model_name": "nvidia/segformer-b0-finetuned-ade-512-512",
            "device": "cpu",
            "processor": None,
            "model": None,
            "id2label": {0: "wall", 2: "sky"},
            "palette": np.array([[180, 120, 80], [90, 140, 210], [110, 175, 240]], dtype=np.uint8),
            "segmented_dir": str(seg_dir),
            "reports_dir": str(tmp_path / "reports"),
            "segment_pil_image": lambda img, p, m, d: np.zeros((img.size[1], img.size[0]), dtype=np.int32),
            "mask_to_color_image": lambda mask, pal: Image.new("RGB", (mask.shape[1], mask.shape[0]), (120, 150, 180)),
            "build_report_rows": lambda name, mask, labels: [
                {
                    "image_filename": name,
                    "predicted_class_id": 0,
                    "predicted_class_name": "wall",
                    "pixel_count": 1024,
                    "percentage_of_image_pixels": 100.0,
                }
            ],
            "limitation_note": "ADE20K test bundle.",
        },
    )

    buf = io.BytesIO()
    Image.new("RGB", (64, 64), (100, 120, 140)).save(buf, format="PNG")
    png_bytes = buf.getvalue()

    # Viewer A runs 1 prediction & 1 CV analysis
    assert client.post(
        "/predict",
        headers=viewer_a_h,
        json={
            "task_type": "Excavation",
            "contractor": "Apex Builders",
            "planned_duration": 8,
            "crew_size": 12,
            "material_cost": 40000.0,
            "weather_risk": 2,
            "complexity_level": 4,
        },
    ).status_code == 200
    assert client.post(
        "/analyze-image",
        headers=viewer_a_h,
        files={"file": ("alpha.png", png_bytes, "image/png")},
    ).status_code == 200

    # Viewer B runs 2 predictions
    for _ in range(2):
        assert client.post(
            "/predict",
            headers=viewer_b_h,
            json={
                "task_type": "Concrete Pouring",
                "contractor": "BridgeCore Engineering",
                "planned_duration": 10,
                "crew_size": 14,
                "material_cost": 65000.0,
                "weather_risk": 3,
                "complexity_level": 6,
            },
        ).status_code == 200

    a_counts = client.get("/api/v1/analytics", headers=viewer_a_h).json()["database_counts"]
    b_counts = client.get("/api/v1/analytics", headers=viewer_b_h).json()["database_counts"]
    admin_counts = client.get("/api/v1/analytics", headers=admin_h).json()["database_counts"]

    assert a_counts["ml_predictions_logged"] == 1
    assert a_counts["cv_analyses_logged"] == 1
    assert b_counts["ml_predictions_logged"] == 2
    assert b_counts["cv_analyses_logged"] == 0
    assert admin_counts["ml_predictions_logged"] == 3
    assert admin_counts["cv_analyses_logged"] == 1


def test_parallel_workspace_delay_insights_handles_weather_offline_quickly(monkeypatch):
    _, admin_h = _create_user_headers("delay_fast_admin", "administrator")

    def _fail_fast(*args, **kwargs):
        raise RuntimeError("Network offline")

    monkeypatch.setattr(
        "backend.services.delay_intelligence_service.get_rainfall_forecast",
        _fail_fast,
    )

    t0 = time.perf_counter()
    resp = client.get("/api/v1/predictions/workspace-insights?include_weather=true", headers=admin_h)
    elapsed = time.perf_counter() - t0
    assert resp.status_code == 200
    body = resp.json()
    assert body["summary"]["total_tasks"] == 10
    assert body["server_time"]["timezone"] == "Asia/Kolkata"
    assert body["evaluated_at"].endswith("+05:30")
    assert elapsed < 5.0

