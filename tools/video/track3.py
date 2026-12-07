"""Track a two-part top (red upper half, teal lower half) and a blue opponent in
overhead footage of a dark stadium, and write their paths in stadium coordinates.

usage: python3 -I tools/video/track3.py CLIP.mp4 OUT.json --rounds 19.7-35,39.3-57 [--opp blue]

The green rail is found in the picture and its inner edge is taken as the
182.5 mm rail radius. Each round is a "start-end" time window in seconds.
Rows are [t, bulletX, bulletY, bodyX, bodyY, oppX, oppY] in metres (null when a
top was not found), t counted from the start of the window.
"""
import sys, site
sys.path.append(site.getusersitepackages())
import argparse, json, subprocess
import numpy as np

R_RAIL = 0.1825
W, H = 640, 360
ap = argparse.ArgumentParser(); ap.add_argument('clip'); ap.add_argument('out'); ap.add_argument('--rounds', required=True); ap.add_argument('--fps', type=float, default=30)
ap.add_argument('--opp', default='blue')
a = ap.parse_args()

def hsv(x):
    x = x.astype(np.float32) / 255.0
    mx = x.max(-1); mn = x.min(-1); d = mx - mn; r, g, b = x[..., 0], x[..., 1], x[..., 2]
    h = np.zeros_like(mx); m = d > 1e-6
    rc = m & (mx == r); gc = m & (mx == g) & ~rc; bc = m & ~rc & ~gc
    h[rc] = ((g - b)[rc] / d[rc]) % 6; h[gc] = (b - r)[gc] / d[gc] + 2; h[bc] = (r - g)[bc] / d[bc] + 4
    return h * 60.0, np.where(mx > 0, d / np.maximum(mx, 1e-6), 0), mx

def frames(t0, t1):
    cmd = ['ffmpeg', '-loglevel', 'error', '-ss', str(t0), '-t', str(t1 - t0), '-i', a.clip, '-vf', f'fps={a.fps},scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)

def blob(mask, min_px=18, reach=22):
    ys, xs = np.nonzero(mask)
    if len(xs) < min_px: return None
    cx, cy = np.median(xs), np.median(ys)
    for _ in range(3):
        k = (xs - cx) ** 2 + (ys - cy) ** 2 < reach * reach
        if k.sum() < min_px: return None
        cx, cy = xs[k].mean(), ys[k].mean()
    return cx, cy, int(k.sum())

OPP = {'blue': (200, 236, 0.2, 0.62, 0.4), 'yellow': (38, 68, 0.3, 1.0, 0.5)}[a.opp]
out = {'fps': a.fps, 'rounds': []}
rail = None
for win in a.rounds.split(','):
    t0, t1 = [float(v) for v in win.split('-')]
    F = frames(t0, t1)
    if rail is None:
        # rail from the green ring, median over a few frames of this window
        h, s, v = hsv(F[len(F) // 2])
        ys, xs = np.nonzero((h > 95) & (h < 150) & (s > 0.45) & (v > 0.4))
        cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
        rr = np.hypot(xs - cx, ys - cy)
        rail = (cx, cy, float(np.percentile(rr, 12)))  # inner edge of the ring, ignoring the notch
        print(f'rail centre {cx:.0f},{cy:.0f} inner radius {rail[2]:.0f} px of {W}x{H}')
    cx, cy, rpx = rail; k = R_RAIL / rpx
    jj, ii = np.meshgrid(np.arange(W), np.arange(H)); inside = np.hypot(jj - cx, ii - cy) < rpx * 1.02
    rows = []
    for n, f in enumerate(F):
        h, s, v = hsv(f)
        red = inside & ((h > 338) | (h < 12)) & (s > 0.5) & (v > 0.4)
        teal = inside & (h > 176) & (h < 200) & (s > 0.5) & (v > 0.35)
        lo, hi, s0, s1, v0 = OPP
        opp = inside & (h > lo) & (h < hi) & (s > s0) & (s < s1) & (v > v0)
        row = [round(n / a.fps, 4)]
        for m in (red, teal, opp):
            b = blob(m)
            row += [None, None] if b is None else [round((b[0] - cx) * k, 4), round(-(b[1] - cy) * k, 4)]
        rows.append(row)
    found = [sum(1 for r in rows if r[1 + 2 * j] is not None) / len(rows) for j in range(3)]
    print(f'round {t0}-{t1}: {len(rows)} frames, found bullet {found[0]:.0%} body {found[1]:.0%} opponent {found[2]:.0%}')
    out['rounds'].append({'t0': t0, 't1': t1, 'rows': rows})
json.dump(out, open(a.out, 'w'))
