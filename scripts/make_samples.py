"""Génère les images d'exemple de l'Assistant (partie VLM) dans frontend/public/samples/.

Images synthétiques créées par l'équipe (aucune photo tierce) :
exercice de maths, graphique, facture, paysage, panneau routier.
Usage : python -m scripts.make_samples
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "samples"
FONTS = Path("C:/Windows/Fonts")


def font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    for name in (("arialbd.ttf" if bold else "arial.ttf"), "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"):
        for base in (FONTS, Path("/usr/share/fonts/truetype/dejavu")):
            if (base / name).exists():
                return ImageFont.truetype(str(base / name), size)
    return ImageFont.load_default(size)


def exercise() -> Image.Image:
    img = Image.new("RGB", (1200, 900), (250, 248, 240))
    d = ImageDraw.Draw(img)
    for y in range(120, 900, 44):                       # lignes de cahier
        d.line([(60, y), (1140, y)], fill=(198, 215, 236), width=2)
    d.line([(130, 0), (130, 900)], fill=(236, 150, 150), width=3)
    ink = (28, 52, 120)
    d.text((160, 60), "Exercice 3  (4 points)", font=font(44, True), fill=(180, 40, 40))
    d.text((160, 150), "Résoudre dans R l'équation :", font=font(38), fill=ink)
    d.text((300, 240), "2x² − 8x + 6 = 0", font=font(64, True), fill=ink)
    d.text((160, 380), "1) Calculer le discriminant Δ.", font=font(36), fill=ink)
    d.text((160, 450), "2) En déduire les deux solutions x1 et x2.", font=font(36), fill=ink)
    d.text((160, 520), "3) Factoriser 2x² − 8x + 6.", font=font(36), fill=ink)
    return img.rotate(-1.2, resample=Image.BICUBIC, fillcolor=(235, 232, 222))


def chart() -> Image.Image:
    img = Image.new("RGB", (1280, 800), (255, 255, 255))
    d = ImageDraw.Draw(img)
    d.text((70, 40), "Ventes mensuelles 2026 (k TND)", font=font(40, True), fill=(20, 24, 32))
    months = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin"]
    values = [42, 55, 51, 68, 74, 89]
    x0, y0, h = 140, 700, 520
    for i in range(0, 101, 20):
        y = y0 - h * i / 100
        d.line([(x0, y), (1200, y)], fill=(232, 234, 238), width=2)
        d.text((70, y - 14), str(i), font=font(24), fill=(110, 116, 126))
    for i, (m, v) in enumerate(zip(months, values)):
        x = x0 + 40 + i * 175
        top = y0 - h * v / 100
        d.rounded_rectangle([x, top, x + 110, y0], radius=10, fill=(37, 125, 224))
        d.text((x + 28, top - 40), str(v), font=font(28, True), fill=(20, 24, 32))
        d.text((x + 30, y0 + 18), m, font=font(28), fill=(70, 76, 86))
    d.line([(x0, y0), (1200, y0)], fill=(150, 156, 166), width=3)
    return img


def invoice() -> Image.Image:
    img = Image.new("RGB", (1240, 1754), "white")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 1240, 170], fill=(15, 122, 85))
    d.text((70, 52), "FACTURE N° 2026-118", font=font(56, True), fill="white")
    d.text((70, 220), "Société Médina Tech SARL\n12, rue de Marseille — 1000 Tunis", font=font(32), fill=(40, 40, 40), spacing=10)
    d.text((760, 220), "Date : 02/12/2026\nClient : ENET'Com", font=font(32), fill=(40, 40, 40), spacing=10)
    y = 420
    d.rectangle([70, y, 1170, y + 60], fill=(236, 240, 238))
    for x, t in ((90, "Désignation"), (700, "Qté"), (820, "Prix unit."), (1010, "Total")):
        d.text((x, y + 14), t, font=font(30, True), fill=(30, 30, 30))
    rows = [("Hébergement cloud (mois)", 3, 420.0), ("Licence logiciel", 5, 96.0), ("Maintenance", 1, 350.0), ("Formation équipe", 2, 275.0)]
    y += 80
    ht = 0.0
    for name, q, pu in rows:
        tot = q * pu
        ht += tot
        for x, t in ((90, name), (710, str(q)), (820, f"{pu:,.3f}".replace(",", " ")), (1010, f"{tot:,.3f}".replace(",", " "))):
            d.text((x, y), t, font=font(30), fill=(40, 40, 40))
        y += 64
        d.line([(70, y - 14), (1170, y - 14)], fill=(225, 225, 225), width=2)
    tva = ht * 0.19
    y += 40
    for label, val, b in (("Total HT", ht, False), ("TVA 19 %", tva, False), ("Total TTC", ht + tva, True)):
        d.text((760, y), label, font=font(34, b), fill=(20, 20, 20))
        d.text((1010, y), f"{val:,.3f}".replace(",", " ") + " DT", font=font(34, b), fill=(15, 122, 85) if b else (20, 20, 20))
        y += 60
    d.text((70, 1600), "Merci pour votre confiance.", font=font(30), fill=(120, 120, 120))
    return img


def landscape() -> Image.Image:
    w, h = 1600, 1066
    rng = np.random.default_rng(7)
    y = np.linspace(0, 1, h)[:, None, None]
    sky = np.concatenate([255 - 120 * y, 170 - 40 * y, 120 + 100 * y], axis=2) * np.ones((1, w, 1))
    img = Image.fromarray(np.clip(sky, 0, 255).astype("uint8"))
    d = ImageDraw.Draw(img)
    d.ellipse([1040, 260, 1220, 440], fill=(255, 214, 120))
    xs = np.arange(w)
    for base, amp, freq, col in ((560, 120, 0.004, (96, 84, 120)), (640, 90, 0.007, (70, 72, 98)), (720, 50, 0.012, (44, 60, 70))):
        ridge = base - amp * np.abs(np.sin(xs * freq + base)) - 30 * np.sin(xs * freq * 3.1)
        d.polygon([(0, h)] + [(int(x), int(r)) for x, r in zip(xs[::8], ridge[::8])] + [(w, h)], fill=col)
    d.rectangle([0, 780, w, h], fill=(40, 80, 110))
    img = img.filter(ImageFilter.GaussianBlur(1.2))
    arr = np.asarray(img, dtype=np.float32) + rng.normal(0, 9, (h, w, 3))
    return Image.fromarray(np.clip(arr, 0, 255).astype("uint8"))


def sign() -> Image.Image:
    rng = np.random.default_rng(3)
    base = np.linspace(150, 210, 900)[:, None, None] * np.array([[[0.85, 0.95, 1.0]]]) * np.ones((1, 1200, 1))
    img = Image.fromarray(np.clip(base + rng.normal(0, 10, base.shape), 0, 255).astype("uint8"))
    d = ImageDraw.Draw(img)
    d.rectangle([580, 520, 620, 900], fill=(120, 120, 125))
    d.rounded_rectangle([220, 160, 980, 540], radius=26, fill=(20, 82, 160), outline="white", width=10)
    d.text((280, 210), "Tunis Centre", font=font(64, True), fill="white")
    d.text((280, 300), "Aéroport Tunis-Carthage", font=font(46), fill="white")
    d.text((280, 380), "La Marsa", font=font(46), fill="white")
    d.text((800, 440), "12 km", font=font(46, True), fill=(255, 214, 0))
    d.polygon([(860, 230), (940, 270), (860, 310)], fill="white")
    return img.filter(ImageFilter.GaussianBlur(0.6))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    exercise().save(OUT / "exercice-maths.jpg", quality=88)
    chart().save(OUT / "graphique-ventes.png")
    invoice().save(OUT / "facture.png")
    landscape().save(OUT / "paysage.jpg", quality=88)
    sign().save(OUT / "panneau.jpg", quality=88)
    print("Images écrites dans", OUT)


if __name__ == "__main__":
    main()
