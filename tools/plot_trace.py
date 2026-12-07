"""Draw simulated (and optionally video-tracked) paths on a top view of the stadium.
usage: python3 -I tools/plot_trace.py trace.json out.png [t0 t1]"""
import json, math, sys
from PIL import Image, ImageDraw

R = 0.1825
def draw(trace_path, out_path, t0=0.0, t1=1e9, size=900):
    tr = json.load(open(trace_path))
    S = size / 0.46
    cx = cy = size / 2
    P = lambda x, y: (cx + x * S, cy - y * S)
    im = Image.new('RGB', (size, size), (250, 250, 248))
    d = ImageDraw.Draw(im)
    d.ellipse([*P(-R, R), *P(R, -R)], outline=(40, 160, 80), width=3)
    d.ellipse([*P(-0.105, 0.105), *P(0.105, -0.105)], outline=(200, 200, 200), width=1)
    xh = math.asin(0.095 / R); oe = xh + math.radians(4) + 0.12 / R
    for a0, a1, col in [(-xh, xh, (220, 60, 60)), (xh + math.radians(4), oe, (230, 150, 30)), (-oe, -xh - math.radians(4), (230, 150, 30))]:
        pts = [P(R * math.sin(a0 + (a1 - a0) * i / 20), -R * math.cos(a0 + (a1 - a0) * i / 20)) for i in range(21)]
        d.line(pts, fill=col, width=7)
    cols = [(30, 99, 224), (214, 43, 43), (20, 150, 80)]
    n = (len(tr['rows'][0]) - 1) // 3
    for p in range(n):
        pts = [P(r[1 + 3 * p], r[2 + 3 * p]) for r in tr['rows'] if t0 <= r[0] <= t1]
        if len(pts) > 1:
            d.line(pts, fill=cols[p % 3], width=2)
            x, y = pts[0]; d.ellipse([x - 5, y - 5, x + 5, y + 5], outline=cols[p % 3], width=2)
            x, y = pts[-1]; d.rectangle([x - 5, y - 5, x + 5, y + 5], fill=cols[p % 3])
    for e in tr.get('events', []):
        if e['type'] == 'hit' and t0 <= e['t'] <= t1:
            x, y = P(e['x'], e['y']); s = 3 + min(10, e['impulse'] * 60)
            d.ellipse([x - s, y - s, x + s, y + s], outline=(0, 0, 0))
    d.text((10, 10), ' vs '.join(tr['players']) + f"   {tr['result']['finish']}  t={tr['result']['t']:.1f}s", fill=(0, 0, 0))
    im.save(out_path)

if __name__ == '__main__':
    a = sys.argv
    draw(a[1], a[2], float(a[3]) if len(a) > 3 else 0.0, float(a[4]) if len(a) > 4 else 1e9)
