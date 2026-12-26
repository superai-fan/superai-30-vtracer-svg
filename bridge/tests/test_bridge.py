import base64
import io
from pathlib import Path
import sys

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

BRIDGE_DIR = Path(__file__).resolve().parents[1]
if str(BRIDGE_DIR) not in sys.path:
    sys.path.insert(0, str(BRIDGE_DIR))

from server import app  # noqa: E402


client = TestClient(app)


def make_test_png_base64(with_data_uri: bool = True) -> str:
    img = Image.new("RGBA", (64, 64), (255, 255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.rectangle([8, 8, 30, 54], fill=(15, 23, 42, 255))
    draw.ellipse([32, 16, 58, 42], fill=(22, 163, 74, 255))
    draw.polygon([(20, 46), (48, 46), (34, 60)], fill=(37, 99, 235, 255))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}" if with_data_uri else b64


def test_health_endpoint() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["engine"] == "pillow+numpy"
    assert data["presets_count"] >= 3


def test_presets_crud_and_edge_cases() -> None:
    # List initial presets
    list_resp = client.get("/api/presets")
    assert list_resp.status_code == 200
    presets = list_resp.json()["presets"]
    assert any(p["id"] == "flat-logo" for p in presets)

    # Create custom preset
    create_resp = client.post(
        "/api/presets",
        json={
            "name": "测试自定义预设",
            "description": "单元测试验证",
            "options": {
                "color_mode": "color",
                "curve_mode": "spline",
                "color_count": 6,
                "filter_speckle": 8,
                "corner_threshold": 55,
                "smoothness": 70,
            },
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    preset_id = created["id"]
    assert created["name"] == "测试自定义预设"

    # Prevent deleting built-in preset
    del_builtin = client.delete("/api/presets/flat-logo")
    assert del_builtin.status_code == 400

    # Delete custom preset
    del_resp = client.delete(f"/api/presets/{preset_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["status"] == "deleted"

    # Deleting non-existent preset returns 404
    missing_resp = client.delete(f"/api/presets/{preset_id}")
    assert missing_resp.status_code == 404


def test_vectorize_color_and_binary_modes() -> None:
    png_b64 = make_test_png_base64(with_data_uri=True)

    # Color spline mode
    color_resp = client.post(
        "/api/vectorize",
        json={
            "input_name": "logo.png",
            "image_base64": png_b64,
            "color_mode": "color",
            "curve_mode": "spline",
            "color_count": 6,
            "filter_speckle": 4,
            "corner_threshold": 60,
            "smoothness": 65,
            "ignore_white_background": True,
        },
    )
    assert color_resp.status_code == 200
    body = color_resp.json()
    assert body["svg"].startswith("<svg")
    assert "</svg>" in body["svg"]
    assert "<path" in body["svg"]
    assert body["width"] == 64
    assert body["height"] == 64
    assert body["path_count"] >= 2
    assert body["node_count"] > 6
    assert body["svg_bytes"] > 100
    assert len(body["palette"]) >= 2

    # Binary polygon mode
    bin_resp = client.post(
        "/api/vectorize",
        json={
            "input_name": "stamp.png",
            "image_base64": make_test_png_base64(with_data_uri=False),
            "color_mode": "binary",
            "curve_mode": "polygon",
            "binary_threshold": 200,
            "filter_speckle": 4,
        },
    )
    assert bin_resp.status_code == 200
    bin_body = bin_resp.json()
    assert bin_body["svg"].startswith("<svg")
    assert bin_body["path_count"] >= 1
    assert bin_body["palette"][0]["hex"] == "#0F172A"

    # Invalid image payload returns 400
    bad_resp = client.post(
        "/api/vectorize",
        json={
            "input_name": "broken.png",
            "image_base64": "not-valid-base64!!!",
        },
    )
    assert bad_resp.status_code == 400


def test_jobs_lifecycle() -> None:
    png_b64 = make_test_png_base64()

    create_resp = client.post(
        "/api/jobs",
        json={
            "input_name": "icon-job.png",
            "image_base64": png_b64,
            "color_mode": "color",
            "color_count": 6,
        },
    )
    assert create_resp.status_code == 201
    job = create_resp.json()
    job_id = job["job_id"]
    assert job["status"] == "completed"
    assert job["result"]["svg"].startswith("<svg")

    list_resp = client.get("/api/jobs")
    assert list_resp.status_code == 200
    assert any(j["job_id"] == job_id for j in list_resp.json()["jobs"])

    detail_resp = client.get(f"/api/jobs/{job_id}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["job_id"] == job_id

    cancel_resp = client.post(f"/api/jobs/{job_id}/cancel")
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"

    missing = client.get("/api/jobs/non-existent-id")
    assert missing.status_code == 404


def test_batch_endpoint() -> None:
    png_b64 = make_test_png_base64()
    resp = client.post(
        "/api/batch",
        json={
            "items": [
                {"input_name": "a.png", "image_base64": png_b64, "color_mode": "color"},
                {"input_name": "b.png", "image_base64": png_b64, "color_mode": "binary"},
            ]
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 2
    assert data["succeeded"] == 2
    assert data["failed"] == 0
    for item in data["items"]:
        assert item["status"] == "completed"
        assert item["result"]["svg"].startswith("<svg")
        assert item["result"]["path_count"] >= 1
