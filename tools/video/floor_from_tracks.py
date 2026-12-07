"""Estimate the floor slope from how a top's path curves in tracked footage.
While a top is rolling freely (the other top is far away), its inward
acceleration is close to g times the floor slope under it. Works best on a
ball-tipped top, which the floor barely drives sideways.
usage: python3 -I tools/video/floor_from_tracks.py TRACK.json [...] --top 1"""
import sys, site
sys.path.append(site.getusersitepackages())
import argparse, json, math
ap = argparse.ArgumentParser(); ap.add_argument('tracks', nargs='+'); ap.add_argument('--top', type=int, default=1); ap.add_argument('--lag', type=int, default=3)
a = ap.parse_args()
bins = {}
for f in a.tracks:
    d = json.load(open(f)); rows = d['rows']; fps = d['fps']; k = a.top; o = 1 - k; L = a.lag; h = L / fps
    for i in range(L, len(rows) - L):
        p0, p1, p2 = rows[i - L], rows[i], rows[i + L]
        if any(r[1 + 3 * k] is None for r in (p0, p1, p2)): continue
        if abs((p2[0] - p0[0]) - 2 * h) > 1e-3: continue
        x, y = p1[1 + 3 * k], p1[2 + 3 * k]; r = math.hypot(x, y)
        # skip frames where the other top is close enough to be touching
        if p1[1 + 3 * o] is not None and math.hypot(p1[1 + 3 * o] - x, p1[2 + 3 * o] - y) < 0.075: continue
        ax = (p2[1 + 3 * k] - 2 * x + p0[1 + 3 * k]) / (h * h); ay = (p2[2 + 3 * k] - 2 * y + p0[2 + 3 * k]) / (h * h)
        v = math.hypot(p2[1 + 3 * k] - p0[1 + 3 * k], p2[2 + 3 * k] - p0[2 + 3 * k]) / (2 * h)
        if r < 0.015 or v < 0.12 or v > 2.5: continue
        ar = (ax * x + ay * y) / r  # outward positive
        bins.setdefault(int(r / 0.02), []).append(-ar / 9.81)
print('radius band   samples   slope (median)   quartiles')
for b in sorted(bins):
    v = sorted(bins[b]); n = len(v)
    if n < 12: continue
    print(f'{b * 20:3d}-{b * 20 + 20:3d} mm   {n:5d}     {v[n // 2]:+.3f}        {v[n // 4]:+.3f} .. {v[3 * n // 4]:+.3f}')
