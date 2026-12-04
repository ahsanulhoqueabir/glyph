"""Generate GLYPH extension icons from the brand source image.

The brand mark lives in brand/source and is intentionally kept separate from
application UI code, so the logo can be swapped without touching components.
Usage: python3 scripts/make-icons.py
"""
from pathlib import Path
from PIL import Image
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "brand" / "source" / "glyph-logo-source.png"

im = Image.open(SRC).convert("RGBA")
a = np.array(im)
# Ink = opaque and not near-white (source may be transparent or white-backed).
rgb = a[:, :, :3].astype(int)
ink = (a[:, :, 3] > 24) & (rgb.min(axis=2) < 235)
ys, xs = np.where(ink)
x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
a[~ink, 3] = 0
mark = Image.fromarray(a).crop((x0, y0, x1 + 1, y1 + 1))
w, h = mark.size
side = int(max(w, h) * 1.12)
canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
canvas.paste(mark, ((side - w) // 2, (side - h) // 2), mark)

(ROOT / "public" / "icons").mkdir(parents=True, exist_ok=True)
(ROOT / "public" / "brand").mkdir(parents=True, exist_ok=True)
for size in (16, 32, 48, 128):
    canvas.resize((size, size), Image.LANCZOS).save(ROOT / "public" / "icons" / f"icon-{size}.png")
canvas.resize((256, 256), Image.LANCZOS).save(ROOT / "public" / "brand" / "glyph-mark.png")
(ROOT / "src" / "shared" / "brand").mkdir(parents=True, exist_ok=True)
canvas.resize((32, 32), Image.LANCZOS).save(ROOT / "src" / "shared" / "brand" / "glyph-mark-32.png", optimize=True)
print("bbox", (x0, y0, x1, y1), "-> icons written")
