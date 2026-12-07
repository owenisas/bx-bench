"""Track two spinning tops in fixed-camera footage and write their paths in
stadium coordinates.

usage: python3 -I tools/video/track.py FRAMES_DIR OUT.json --fps 30 --rail cx,cy,ax,ay[,rot_deg]
         --back down|up|left|right --a blue --b yellow [--t0 s --t1 s]

FRAMES_DIR holds frames extracted with ffmpeg (f_%05d.jpg). The rail is given
as an ellipse in pixel units (centre, half-axes); it maps to the 182.5 mm
rail radius. `--back` says where the rail's notch (the back of the stadium)
is in the picture. Colours pick which top is which.
"""
import sys, site
sys.path.append(site.getusersitepackages())
import argparse, glob, json, math, os
import numpy as np
from PIL import Image

R_RAIL = 0.1825
HUES = {  # hue range in degrees, min saturation, min value
    'blue': (195, 255, 0.28, 0.25), 'yellow': (38, 68, 0.28, 0.5), 'red': (335, 20, 0.35, 0.3), 'green': (85, 160, 0.3, 0.3),
    'pink': (338, 14, 0.16, 0.55),  # a red top seen spinning: its colour is washed out to pink
}

def hsv(a):
    a = a.astype(np.float32) / 255.0
    mx = a.max(-1); mn = a.min(-1); d = mx - mn
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h = np.zeros_like(mx)
    m = d > 1e-6
    rc = m & (mx == r); gc = m & (mx == g) & ~rc; bc = m & ~rc & ~gc
    h[rc] = ((g - b)[rc] / d[rc]) % 6
    h[gc] = (b - r)[gc] / d[gc] + 2
    h[bc] = (r - g)[bc] / d[bc] + 4
    return h * 60.0, np.where(mx > 0, d / np.maximum(mx, 1e-6), 0), mx

def hue_mask(h, s, v, name):
    lo, hi, smin, vmin = HUES[name]
    inr = (h >= lo) & (h <= hi) if lo <= hi else (h >= lo) | (h <= hi)
    return inr & (s >= smin) & (v >= vmin)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('frames'); ap.add_argument('out')
    ap.add_argument('--fps', type=float, default=30)
    ap.add_argument('--rail', required=True)
    ap.add_argument('--back', default='up')
    ap.add_argument('--a', default='blue'); ap.add_argument('--b', default='yellow')
    ap.add_argument('--t0', type=float, default=0); ap.add_argument('--t1', type=float, default=1e9)
    ap.add_argument('--min-px', type=int, default=25)
    ap.add_argument('--bg-diff', type=float, default=28)
    a = ap.parse_args()
    rail = [float(x) for x in a.rail.split(',')]
    cx, cy, ax, ay = rail[:4]
    files = sorted(glob.glob(os.path.join(a.frames, 'f_*.jpg')))
    i0 = int(a.t0 * a.fps); i1 = min(len(files), int(a.t1 * a.fps))
    files = files[i0:i1]
    if not files: raise SystemExit('no frames in range')
    # background: per-pixel median over a spread of frames (camera is fixed)
    pick = files[:: max(1, len(files) // 40)][:40]
    bg = np.median(np.stack([np.asarray(Image.open(f).convert('RGB'), dtype=np.uint8) for f in pick]), axis=0)
    H, W = bg.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    inside = ((xx - cx) / (ax * 1.02)) ** 2 + ((yy - cy) / (ay * 1.02)) ** 2 <= 1.0
    sx, sy = {'up': (1, -1), 'down': (-1, 1)}.get(a.back, (1, -1))
    def to_stadium(u, v):
        if a.back in ('up', 'down'):
            return sx * (u - cx) / ax * R_RAIL, sy * (v - cy) / ay * R_RAIL
        # notch at left or right: rotate by a quarter turn
        k = 1 if a.back == 'right' else -1
        return k * -(v - cy) / ay * R_RAIL * -1, k * (u - cx) / ax * R_RAIL
    rows = []; last = {a.a: None, a.b: None}
    for n, f in enumerate(files):
        im = np.asarray(Image.open(f).convert('RGB'), dtype=np.uint8)
        diff = np.abs(im.astype(np.int16) - bg.astype(np.int16)).max(-1) > a.bg_diff
        h, s, v = hsv(im)
        row = [round((i0 + n) / a.fps, 4)]
        for name in (a.a, a.b):
            m = hue_mask(h, s, v, name) & inside & diff
            # stay with the blob near the last position once we have one
            if last[name] is not None:
                lu, lv = last[name]
                near = (xx - lu) ** 2 + (yy - lv) ** 2 <= (0.45 * ax) ** 2
                if (m & near).sum() >= a.min_px: m = m & near
            cnt = int(m.sum())
            if cnt >= a.min_px:
                u = float(xx[m].mean()); vv = float(yy[m].mean())
                # one refinement around the first estimate rejects stray pixels
                near = m & ((xx - u) ** 2 + (yy - vv) ** 2 <= (0.2 * ax) ** 2)
                if near.sum() >= a.min_px: u = float(xx[near].mean()); vv = float(yy[near].mean())
                last[name] = (u, vv)
                x, y = to_stadium(u, vv)
                row += [round(x, 5), round(y, 5), cnt]
            else:
                row += [None, None, cnt]
        rows.append(row)
    json.dump({'fps': a.fps, 'tops': [a.a, a.b], 'rail_px': rail, 'back': a.back, 'columns': 't, then x y pixels per top', 'rows': rows}, open(a.out, 'w'))
    ok = [sum(1 for r in rows if r[1 + 3 * k] is not None) for k in range(2)]
    print(f'{len(rows)} frames, found {a.a} in {ok[0]}, {a.b} in {ok[1]}')

if __name__ == '__main__':
    main()
