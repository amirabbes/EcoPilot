"""Analyse locale d'une image jointe, sans IA : ce qu'un modèle de vision (VLM) en ferait.

Un VLM ne « voit » pas une image d'un bloc : il la redimensionne, la découpe en tuiles ou en patchs,
puis un encodeur de vision transforme chaque morceau en tokens visuels, ajoutés aux tokens du texte.
Le nombre de tokens dépend donc de la résolution et de la famille du modèle. Les règles ci-dessous
suivent la documentation publique des fournisseurs ; ce sont des estimations, pas des mesures.

L'image n'est ni stockée ni envoyée à un modèle : seules ses métadonnées sont calculées.
"""
from __future__ import annotations

import base64
import io
import math
from dataclasses import asdict, dataclass

import numpy as np
from PIL import Image, ImageOps

MAX_BYTES = 10 * 1024 * 1024          # 10 Mo
MAX_PIXELS = 40_000_000               # protection contre les « bombes » de décompression
LIGHT_SIDE = 768                      # résolution conseillée pour économiser des tokens

Image.MAX_IMAGE_PIXELS = MAX_PIXELS


@dataclass
class Family:
    key: str
    label: str
    method: str          # explication courte du découpage
    unit: str            # nom du morceau (tuile, patch)
    resized: tuple[int, int]
    grid: tuple[int, int]  # colonnes, lignes
    tokens: int
    tokens_light: int    # si l'image est réduite à LIGHT_SIDE px de côté maximum
    tile_px: float       # côté d'un morceau, en pixels de l'image redimensionnée


def _scale(w: int, h: int, factor: float) -> tuple[int, int]:
    factor = min(1.0, factor)
    return max(1, round(w * factor)), max(1, round(h * factor))


def openai_tokens(w: int, h: int) -> tuple[tuple[int, int], tuple[int, int], int]:
    """GPT-4o / GPT-5 / o-series, détail élevé : ≤ 2048 px, côté court ramené à 768, tuiles 512 px."""
    w, h = _scale(w, h, 2048 / max(w, h))
    w, h = _scale(w, h, 768 / min(w, h))
    cols, rows = math.ceil(w / 512), math.ceil(h / 512)
    return (w, h), (cols, rows), 85 + 170 * cols * rows


def anthropic_tokens(w: int, h: int) -> tuple[tuple[int, int], tuple[int, int], int]:
    """Claude : ≈ largeur × hauteur / 750, image réduite au-delà de 1568 px ou ~1600 tokens."""
    f = min(1.0, 1568 / max(w, h), math.sqrt(1600 * 750 / (w * h)))
    if f < 1:
        w, h = max(1, math.floor(w * f)), max(1, math.floor(h * f))
    side = math.sqrt(750)
    return (w, h), (math.ceil(w / side), math.ceil(h / side)), math.ceil(w * h / 750)


def google_tokens(w: int, h: int) -> tuple[tuple[int, int], tuple[int, int], int]:
    """Gemini : 258 tokens si ≤ 384 px, sinon tuiles de 768 px à 258 tokens chacune."""
    if w <= 384 and h <= 384:
        return (w, h), (1, 1), 258
    cols, rows = math.ceil(w / 768), math.ceil(h / 768)
    return (w, h), (cols, rows), 258 * cols * rows


def open_tokens(w: int, h: int) -> tuple[tuple[int, int], tuple[int, int], int]:
    """Modèles ouverts type Qwen2-VL : patchs 14 px fusionnés par 2×2 (28 px), 4 à 1280 tokens."""
    p = 28
    lo, hi = 4 * p * p, 1280 * p * p
    f = 1.0
    if w * h > hi:
        f = math.sqrt(hi / (w * h))
    elif w * h < lo:
        f = math.sqrt(lo / (w * h))
    w2 = max(p, round(w * f / p) * p)
    h2 = max(p, round(h * f / p) * p)
    cols, rows = w2 // p, h2 // p
    return (w2, h2), (cols, rows), cols * rows


TILE_PX = {"openai": 512, "google": 768, "anthropic": math.sqrt(750), "open": 28}

FAMILIES = {
    "openai": ("OpenAI (GPT, o3…)", "Côté court ramené à 768 px, puis découpage en tuiles de 512 px : 170 tokens par tuile + 85.",
               "tuile de 512 px", openai_tokens),
    "google": ("Google (Gemini, Gemma)", "Tuiles de 768 px, 258 tokens chacune (258 au total pour une petite image).",
               "tuile de 768 px", google_tokens),
    "anthropic": ("Anthropic (Claude)", "Environ un token par carré de 27 px (largeur × hauteur / 750), plafonné à ~1 600.",
                  "patch d'environ 27 px", anthropic_tokens),
    "open": ("Modèles ouverts (Llama, Qwen, Mistral…)", "Patchs de 14 px regroupés par 4 : un token par carré de 28 px, entre 4 et 1 280.",
             "patch de 28 px", open_tokens),
}


def family_of(model: str | None) -> str:
    m = (model or "").lower()
    if "gpt" in m or m.startswith(("o1", "o3", "o4")):
        return "openai"
    if "claude" in m:
        return "anthropic"
    if "gemini" in m or "gemma" in m:
        return "google"
    return "open"


def classify_kind(img: Image.Image) -> tuple[str, str]:
    """Nature probable de l'image, par des statistiques de pixels (pas d'IA).

    - document : fond majoritairement blanc et peu saturé ;
    - capture / schéma : beaucoup de zones parfaitement unies (pixels voisins identiques),
      ce qui n'arrive presque jamais sur une photo (bruit du capteur, compression) ;
    - photo : le reste.
    """
    rgb = img.convert("RGB")
    small = np.asarray(rgb.resize((96, 96)), dtype=np.float32) / 255
    mx, mn = small.max(axis=2), small.min(axis=2)
    saturation = float(np.mean(np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)))
    bright = float(np.mean(mx > 0.9))
    # Zones unies mesurées à la résolution d'origine (un redimensionnement lisserait le bruit).
    w, h = rgb.size
    crop = np.asarray(rgb.crop((max(0, w // 2 - 160), max(0, h // 2 - 160), min(w, w // 2 + 160), min(h, h // 2 + 160))), dtype=np.int16)
    flat = float(np.mean(np.all(np.abs(np.diff(crop, axis=1)) <= 1, axis=2))) if crop.shape[1] > 1 else 1.0
    if bright > 0.55 and saturation < 0.12:
        return "document", "Document ou texte (fond clair, peu de couleurs)"
    if flat > 0.6:
        return "graphic", "Capture d'écran, schéma ou graphique (grandes zones unies)"
    return "photo", "Photo (nuances et grain naturels)"


def decode(data: str) -> bytes:
    """Accepte du base64 brut ou une data URL (data:image/png;base64,...)."""
    if data.startswith("data:"):
        data = data.split(",", 1)[1]
    try:
        raw = base64.b64decode(data, validate=True)
    except ValueError as exc:
        raise ValueError("Image illisible : encodage base64 invalide.") from exc
    if len(raw) > MAX_BYTES:
        raise ValueError(f"Image trop lourde ({len(raw) / 1e6:.1f} Mo) : 10 Mo maximum.")
    return raw


def inspect_image(raw: bytes) -> dict:
    try:
        img = Image.open(io.BytesIO(raw))
        fmt = img.format or "inconnu"
        img = ImageOps.exif_transpose(img)
        img.load()
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise ValueError("Image trop grande (plus de 40 mégapixels).") from exc
    except Exception as exc:  # noqa: BLE001 - tout fichier non image
        raise ValueError("Ce fichier n'est pas une image lisible (PNG, JPEG, WebP, GIF ou BMP).") from exc

    w, h = img.size
    kind, kind_label = classify_kind(img)
    light = (w, h) if max(w, h) <= LIGHT_SIDE else _scale(w, h, LIGHT_SIDE / max(w, h))
    families = []
    for key, (label, method, unit, fn) in FAMILIES.items():
        resized, grid, tokens = fn(w, h)
        tile = float(max(resized)) if grid == (1, 1) else TILE_PX[key]
        families.append(asdict(Family(key, label, method, unit, resized, grid, tokens, fn(*light)[2], round(tile, 2))))
    return {
        "width": w, "height": h, "format": fmt, "size_kb": round(len(raw) / 1024, 1),
        "megapixels": round(w * h / 1e6, 2), "kind": kind, "kind_label": kind_label,
        "light_size": light, "families": families,
    }
