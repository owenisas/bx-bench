"""Find the rail ring in a frame and fit an ellipse to it.
usage: python3 -I tools/video/fit_rail.py FRAME --rail black|green [--debug out.jpg]
Prints cx,cy,ax,ay in pixels (axis-aligned ellipse through the rail's inner edge)."""
import sys, site
sys.path.append(site.getusersitepackages())
import argparse
import numpy as np
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser()
ap.add_argument('frame'); ap.add_argument('--rail', default='black'); ap.add_argument('--debug')
a = ap.parse_args()
im = Image.open(a.frame).convert('RGB'); A = np.asarray(im).astype(np.float32)
H, W = A.shape[:2]
mx, mn = A.max(-1), A.min(-1)
if a.rail == 'black':
    m = (mx < 70) & ((mx - mn) < 40)
else:
    r, g, b = A[..., 0], A[..., 1], A[..., 2]
    m = (g > 110) & (g > r * 1.35) & (g > b * 1.35)
yy, xx = np.nonzero(m)
if len(xx) < 200: raise SystemExit('rail not found')
# robust fit: iterate, keeping pixels near the current ellipse
cx, cy = xx.mean(), yy.mean(); ax, ay = (xx.max() - xx.min()) / 2, (yy.max() - yy.min()) / 2
for it in range(12):
    # algebraic fit of x'^2/ax^2 + y'^2/ay^2 = 1 with centre: solve A x^2 + B y^2 + C x + D y = 1
    M = np.stack([xx ** 2, yy ** 2, xx, yy], 1).astype(np.float64)
    sol, *_ = np.linalg.lstsq(M, np.ones(len(xx)), rcond=None)
    Aq, Bq, Cq, Dq = sol
    cx, cy = -Cq / (2 * Aq), -Dq / (2 * Bq)
    k = 1 + Aq * cx * cx + Bq * cy * cy
    if Aq <= 0 or Bq <= 0 or k <= 0: break
    ax, ay = (k / Aq) ** 0.5, (k / Bq) ** 0.5
    d = np.sqrt(((xx - cx) / ax) ** 2 + ((yy - cy) / ay) ** 2)
    keep = np.abs(d - 1) < max(0.03, 0.12 - it * 0.01)
    if keep.sum() < 200: break
    yy2, xx2 = np.nonzero(m)
    d2 = np.sqrt(((xx2 - cx) / ax) ** 2 + ((yy2 - cy) / ay) ** 2)
    k2 = np.abs(d2 - 1) < max(0.03, 0.12 - it * 0.01)
    xx, yy = xx2[k2], yy2[k2]
print(f'{cx:.1f},{cy:.1f},{ax:.1f},{ay:.1f}  frame {W}x{H}  rail pixels {len(xx)}')
if a.debug:
    d = ImageDraw.Draw(im)
    d.ellipse([cx - ax, cy - ay, cx + ax, cy + ay], outline=(255, 0, 255), width=2)
    d.line([cx - 8, cy, cx + 8, cy], fill=(255, 0, 255)); d.line([cx, cy - 8, cx, cy + 8], fill=(255, 0, 255))
    im.save(a.debug, quality=85)
