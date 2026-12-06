import base64
import io

import numpy as np
import pytest
from PIL import Image, ImageDraw

from core import vision


def _png(img: Image.Image, fmt: str = "PNG") -> bytes:
    buf = io.BytesIO()
    img.save(buf, fmt)
    return buf.getvalue()


def _photo(w=1600, h=1200) -> Image.Image:
    rng = np.random.default_rng(0)
    x = np.linspace(0, 1, w)[None, :, None]
    y = np.linspace(0, 1, h)[:, None, None]
    arr = np.concatenate([x * 255 + 0 * y, y * 200 + 0 * x, (1 - x) * 180 + 0 * y], axis=2)
    arr = arr + rng.normal(0, 25, arr.shape)
    return Image.fromarray(np.clip(arr, 0, 255).astype("uint8"))


def _document(w=1240, h=1754) -> Image.Image:
    img = Image.new("RGB", (w, h), "white")
    d = ImageDraw.Draw(img)
    for i in range(60):
        d.rectangle([80, 100 + i * 26, 80 + (i * 37) % 900 + 200, 112 + i * 26], fill="black")
    return img


def test_openai_rule_matches_documented_example():
    # Exemple de la documentation : 1024×1024 -> 768×768 -> 4 tuiles -> 765 tokens.
    resized, grid, tokens = vision.openai_tokens(1024, 1024)
    assert resized == (768, 768) and grid == (2, 2) and tokens == 765
    # 2048×4096 -> 1024×2048 -> 768×1536 -> 6 tuiles -> 1105 tokens.
    assert vision.openai_tokens(2048, 4096)[2] == 1105


def test_other_families():
    assert vision.google_tokens(300, 300)[2] == 258
    assert vision.google_tokens(1600, 1200)[2] == 258 * 6
    assert vision.anthropic_tokens(1000, 1000)[2] == 1334
    assert vision.anthropic_tokens(4000, 3000)[2] <= 1600
    _, grid, tokens = vision.open_tokens(1600, 1200)
    assert tokens == grid[0] * grid[1] <= 1280


def test_family_of():
    assert vision.family_of("GPT-5 (high)") == "openai"
    assert vision.family_of("o3") == "openai"
    assert vision.family_of("Gemini 2.5 Flash (Vertex)") == "google"
    assert vision.family_of("Claude 4 Sonnet") == "anthropic"
    assert vision.family_of("Llama 4 Maverick") == "open"


def test_inspect_photo_and_document():
    photo = vision.inspect_image(_png(_photo(), "JPEG"))
    assert (photo["width"], photo["height"], photo["format"]) == (1600, 1200, "JPEG")
    assert photo["kind"] == "photo"
    assert all(f["tokens_light"] <= f["tokens"] for f in photo["families"])
    doc = vision.inspect_image(_png(_document()))
    assert doc["kind"] == "document"
    # Schéma : aplats de couleur sur fond sombre.
    chart = Image.new("RGB", (900, 600), (30, 34, 48))
    d = ImageDraw.Draw(chart)
    for i, c in enumerate([(37, 125, 224), (244, 114, 48), (0, 184, 148)]):
        d.rectangle([120 + i * 240, 560 - 150 * (i + 1), 300 + i * 240, 560], fill=c)
    assert vision.inspect_image(_png(chart))["kind"] == "graphic"


def test_inspect_rejects_non_images():
    with pytest.raises(ValueError):
        vision.inspect_image(b"pas une image du tout")
    with pytest.raises(ValueError):
        vision.decode("@@@ invalide @@@")


def test_api_image():
    from fastapi.testclient import TestClient
    from backend.main import app
    data = "data:image/png;base64," + base64.b64encode(_png(_photo(800, 600))).decode()
    with TestClient(app) as c:
        r = c.post("/api/image", json={"data": data})
        assert r.status_code == 200
        body = r.json()
        assert body["width"] == 800 and len(body["families"]) == 4
        bad = c.post("/api/image", json={"data": base64.b64encode(b"x" * 40).decode()})
        assert bad.status_code == 422
