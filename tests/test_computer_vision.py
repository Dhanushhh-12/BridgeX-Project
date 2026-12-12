"""
tests/test_computer_vision.py - Comprehensive Computer Vision pipeline tests.

Verifies upload validation, JPEG/PNG/RGBA/Grayscale preprocessing, SegFormer
visual mask & overlay output generation, error handling, temp upload cleanup,
model-unavailable 503 responses, and repeated analysis requests.
"""

import io
from pathlib import Path
from fastapi import HTTPException
from fastapi.testclient import TestClient
from PIL import Image

import backend.api.api as api_mod
from tests.test_api import _install_fake_cv_bundle

client = TestClient(api_mod.app)


def _encode_image_bytes(fmt: str, mode: str, size: tuple[int, int] = (64, 48)) -> bytes:
    buf = io.BytesIO()
    color = 128 if mode == "L" else (90, 130, 175)
    Image.new(mode, size, color=color).save(buf, format=fmt)
    return buf.getvalue()


def test_cv_single_image_png_and_overlay_data_urls(monkeypatch, tmp_path: Path):
    uploads_dir, segmented_dir, _ = _install_fake_cv_bundle(monkeypatch, tmp_path)
    png_bytes = _encode_image_bytes("PNG", "RGBA", (80, 60))

    resp = client.post(
        "/analyze-image",
        files={"file": ("site_rgba.png", png_bytes, "image/png")},
        data={"project_id": "BX-DEMO-001", "description": "North pier concrete view"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["upload_status"] == "success"
    assert body["image_format"] == "PNG"
    assert body["segmentation_status"] == "completed"
    assert isinstance(body["processing_time_ms"], (int, float))
    assert body["segmented_mask_data_url"].startswith("data:image/png;base64,")
    assert body["overlay_image_data_url"].startswith("data:image/png;base64,")
    assert isinstance(body["site_region_groups"], list)
    assert len(list(uploads_dir.iterdir())) == 1
    assert len(list(segmented_dir.iterdir())) == 1


def test_cv_grayscale_jpeg_preprocessed_cleanly(monkeypatch, tmp_path: Path):
    _install_fake_cv_bundle(monkeypatch, tmp_path)
    gray_jpg = _encode_image_bytes("JPEG", "L", (64, 48))

    resp = client.post(
        "/analyze-image",
        files={"file": ("gray.jpg", gray_jpg, "image/jpeg")},
    )
    assert resp.status_code == 200
    assert resp.json()["image_format"] == "JPEG"


def test_cv_rejects_empty_undersized_and_corrupted_files(monkeypatch, tmp_path: Path):
    uploads_dir, _, _ = _install_fake_cv_bundle(monkeypatch, tmp_path)

    r_empty = client.post(
        "/analyze-image",
        files={"file": ("empty.jpg", b"", "image/jpeg")},
    )
    assert r_empty.status_code == 400
    assert "empty" in r_empty.json()["message"].lower()

    tiny_png = _encode_image_bytes("PNG", "RGB", (8, 8))
    r_tiny = client.post(
        "/analyze-image",
        files={"file": ("tiny.png", tiny_png, "image/png")},
    )
    assert r_tiny.status_code == 400
    assert "too small" in r_tiny.json()["message"].lower()

    r_bad = client.post(
        "/analyze-image",
        files={"file": ("bad.png", b"\x89PNG\r\n\x1a\ncorrupted", "image/png")},
    )
    assert r_bad.status_code == 400
    assert len(list(uploads_dir.iterdir())) == 0


def test_cv_model_unavailable_503_leaves_no_orphan_upload(monkeypatch, tmp_path: Path):
    uploads_dir = tmp_path / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(api_mod, "UPLOAD_DIR", str(uploads_dir))

    def _fail_bundle():
        raise HTTPException(
            status_code=503,
            detail="Computer vision model could not be loaded right now.",
        )

    monkeypatch.setattr(api_mod, "_get_segformer_bundle", _fail_bundle)
    jpg_bytes = _encode_image_bytes("JPEG", "RGB", (64, 48))

    resp = client.post(
        "/analyze-image",
        files={"file": ("site.jpg", jpg_bytes, "image/jpeg")},
    )
    assert resp.status_code == 503
    assert len(list(uploads_dir.iterdir())) == 0


def test_cv_inference_exception_cleans_up_upload_and_hides_traceback(monkeypatch, tmp_path: Path):
    uploads_dir, _, _ = _install_fake_cv_bundle(monkeypatch, tmp_path)

    def _boom(*args, **kwargs):
        raise RuntimeError("CUDA out of memory secret internal path C:\\Users\\secret")

    monkeypatch.setattr(
        api_mod,
        "_get_segformer_bundle",
        lambda: {
            "model_name": "nvidia/segformer-b0-finetuned-ade-512-512",
            "device": "cpu",
            "processor": object(),
            "model": object(),
            "id2label": {0: "wall"},
            "palette": [[10, 20, 30]],
            "segmented_dir": str(tmp_path / "segmented"),
            "reports_dir": str(tmp_path / "reports"),
            "segment_pil_image": _boom,
            "mask_to_color_image": lambda m, p: Image.new("RGB", (64, 48)),
            "build_report_rows": lambda *a: [],
            "limitation_note": "Test note",
        },
    )

    jpg_bytes = _encode_image_bytes("JPEG", "RGB", (64, 48))
    resp = client.post(
        "/analyze-image",
        files={"file": ("site.jpg", jpg_bytes, "image/jpeg")},
    )
    assert resp.status_code == 500
    assert "Traceback" not in resp.text
    assert "C:\\Users" not in resp.text
    assert len(list(uploads_dir.iterdir())) == 0


def test_cv_repeated_requests_succeed(monkeypatch, tmp_path: Path):
    uploads_dir, segmented_dir, _ = _install_fake_cv_bundle(monkeypatch, tmp_path)
    jpg_bytes = _encode_image_bytes("JPEG", "RGB", (64, 48))

    ids = []
    for i in range(2):
        resp = client.post(
            "/analyze-image",
            files={"file": (f"site_{i}.jpg", jpg_bytes, "image/jpeg")},
        )
        assert resp.status_code == 200
        ids.append(resp.json()["result_id"])

    assert len(set(ids)) == 2
    assert len(list(uploads_dir.iterdir())) == 2
    assert len(list(segmented_dir.iterdir())) == 2
