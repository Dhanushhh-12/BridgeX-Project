"""
tests/test_api_contract_audit.py - Regression Tests for Multi-Date Progress Tracking,
User-Based Custom Project Isolation, and Date Validation.
"""

import secrets
from fastapi.testclient import TestClient
import pytest

from backend.api.api import app
from backend.db.database import ensure_database_initialized, reset_db_init_cache
from backend.services import auth_service

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_contract_db(monkeypatch, tmp_path):
    db_file = tmp_path / "test_contract_audit.db"
    monkeypatch.setenv("BRIDGEX_DB_PATH", str(db_file))
    monkeypatch.setenv("BRIDGEX_JWT_SECRET", secrets.token_urlsafe(48))
    reset_db_init_cache()
    ensure_database_initialized(str(db_file))
    yield db_file
    reset_db_init_cache()


def _user_with_headers(username: str, role: str, assigned_projects=None):
    user = auth_service.create_user_account(
        username=username,
        email=f"{username}@example.org",
        full_name=f"{username} Name",
        password="ContractTest2026!",
        role=role,
        assigned_projects=assigned_projects or [],
    )
    token, _ = auth_service.create_access_token(user)
    return user, {"Authorization": f"Bearer {token}"}


def test_multidate_progress_tracking_preserves_history_without_double_counting():
    _, admin_h = _user_with_headers("prog_admin", "administrator")

    created = client.post(
        "/api/v1/projects",
        headers=admin_h,
        json={
            "project_code": "BX-BRIDGE-DEC",
            "name": "December Bridge Progress Span",
            "project_type": "Arch Bridge",
            "location": "Hyderabad",
            "planned_progress_pct": 0.0,
            "actual_progress_pct": 0.0,
        },
    )
    assert created.status_code == 201

    milestones = [
        ("2026-12-01", 10.0, "Site preparation and abutment surveying"),
        ("2026-12-05", 18.0, "Pier excavation completed"),
        ("2026-12-10", 30.0, "Foundation piling 100% complete"),
        ("2026-12-11", 42.0, "Concrete pier caps cured"),
        ("2026-12-12", 55.0, "Structural steel girder assembly begun"),
    ]
    for udate, pct, desc in milestones:
        resp = client.post(
            "/api/v1/projects/BX-BRIDGE-DEC/progress",
            headers=admin_h,
            json={
                "actual_progress_pct": pct,
                "update_date": udate,
                "description": desc,
            },
        )
        assert resp.status_code == 201
        assert resp.json()["entry"]["update_date"] == udate
        assert resp.json()["project"]["actual_progress_pct"] == pct

    # Invalid future or malformed dates must be rejected cleanly
    assert (
        client.post(
            "/api/v1/projects/BX-BRIDGE-DEC/progress",
            headers=admin_h,
            json={"actual_progress_pct": 60.0, "update_date": "2099-01-01", "description": "Future"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/projects/BX-BRIDGE-DEC/progress",
            headers=admin_h,
            json={"actual_progress_pct": 60.0, "update_date": "2026-02-30", "description": "Invalid"},
        ).status_code
        == 400
    )

    hist = client.get("/api/v1/projects/BX-BRIDGE-DEC/progress/history", headers=admin_h)
    assert hist.status_code == 200
    entries = [h for h in hist.json()["history"] if h["entity_type"] == "project"]
    recorded_dates = [e["update_date"] for e in entries]
    recorded_pcts = [e["actual_progress_pct"] for e in entries]
    for udate, pct, _ in milestones:
        assert udate in recorded_dates
        assert pct in recorded_pcts

    # Current project value must equal latest milestone (55%), never double-counted sum (155%)
    detail = client.get("/api/v1/projects/BX-BRIDGE-DEC", headers=admin_h)
    assert detail.status_code == 200
    assert detail.json()["project"]["actual_progress_pct"] == 55.0


def test_private_custom_project_isolated_from_unassigned_viewer():
    _, admin_h = _user_with_headers("iso_admin", "administrator")
    _, unassigned_viewer_h = _user_with_headers("iso_viewer_unassigned", "viewer")
    _, assigned_viewer_h = _user_with_headers(
        "iso_viewer_assigned",
        "viewer",
        assigned_projects=["BX-PRIV-777"],
    )

    assert (
        client.post(
            "/api/v1/projects",
            headers=admin_h,
            json={
                "project_code": "BX-PRIV-777",
                "name": "Confidential Tender Bridge",
                "project_type": "Viaduct Deck",
                "location": "Vijayawada",
            },
        ).status_code
        == 201
    )

    # Unassigned viewer sees demo reference projects, NOT the private non-demo project
    unassigned_codes = [
        p["project_code"] for p in client.get("/api/v1/projects", headers=unassigned_viewer_h).json()["projects"]
    ]
    assert "BX-DEMO-001" in unassigned_codes
    assert "BX-PRIV-777" not in unassigned_codes
    assert client.get("/api/v1/projects/BX-PRIV-777", headers=unassigned_viewer_h).status_code == 403
    assert client.get("/api/v1/projects/BX-PRIV-777/progress/history", headers=unassigned_viewer_h).status_code == 403

    # Explicitly assigned viewer CAN view it read-only, but still cannot mutate
    assigned_codes = [
        p["project_code"] for p in client.get("/api/v1/projects", headers=assigned_viewer_h).json()["projects"]
    ]
    assert "BX-PRIV-777" in assigned_codes
    assert client.get("/api/v1/projects/BX-PRIV-777", headers=assigned_viewer_h).status_code == 200
    assert (
        client.post(
            "/api/v1/projects/BX-PRIV-777/progress",
            headers=assigned_viewer_h,
            json={"actual_progress_pct": 25.0, "description": "Blocked viewer edit"},
        ).status_code
        == 403
    )
