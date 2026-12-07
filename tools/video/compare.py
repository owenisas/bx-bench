"""Put tracked real battles next to simulated ones.
usage: python3 -I tools/video/compare.py REAL_1.json [REAL_2.json ...] --sim SIM.json --out report.json [--plot out.png]
Each REAL file is one battle from track.py. SIM comes from tools/export_traces.mjs."""
import sys, site, os
sys.path.append(site.getusersitepackages())
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import argparse, json, math
import metrics as M

ap = argparse.ArgumentParser()
ap.add_argument('real', nargs='+'); ap.add_argument('--sim', required=True); ap.add_argument('--out'); ap.add_argument('--plot')
ap.add_argument('--min-seconds', type=float, default=0, help='motion statistics only from simulated battles at least this long, to match the tracked rounds')
a = ap.parse_args()
sim = json.load(open(a.sim))
reals = [json.load(open(f)) for f in a.real]

def pool(stat_list, key):
    v = [s[key] for s in stat_list if s]
    return (sum(v) / len(v), min(v), max(v)) if v else None

report = {'real': [], 'sim': {}}
print('REAL (tracked)')
real_stats = [[], []]
for f, r in zip(a.real, reals):
    row = {'file': os.path.basename(f), 'tops': r['tops']}
    for k in range(2):
        s = M.stats(r['rows'], k, r['fps'])
        real_stats[k].append(s); row[r['tops'][k]] = s
        print(f"  {os.path.basename(f):28s} {r['tops'][k]:7s} {M.fmt(s)}")
    report['real'].append(row)
print('SIM')
sim_stats = [[], []]
long = [b for b in sim['battles'] if b['result']['t'] >= a.min_seconds]
print(f"  motion statistics from {len(long)} of {len(sim['battles'])} simulated battles (at least {a.min_seconds:.0f} s long)")
for b in long:
    for k in range(2):
        sim_stats[k].append(M.stats(b['rows'], k, sim['fps']))
keys = ['speed_median', 'speed_p90', 'speed_p99', 'radius_median_mm', 'radius_p90_mm', 'outer_share', 'ccw_rate_per_s']
print(f"\n{'':24s}" + ''.join(f'{k:>18s}' for k in keys))
for k in range(2):
    for label, st in (('real ' + reals[0]['tops'][k], real_stats[k]), ('sim  ' + sim['tops'][k], sim_stats[k])):
        cells = []
        for key in keys:
            p = pool(st, key)
            cells.append(f"{p[0]:8.2f} ({p[1]:.2f}-{p[2]:.2f})" if p else 'n/a')
        print(f'{label:24s}' + ''.join(f'{c:>18s}' for c in cells))
        report['sim' if label.startswith('sim') else 'real_pooled'] = report.get('sim' if label.startswith('sim') else 'real_pooled', {})
        report['sim' if label.startswith('sim') else 'real_pooled'][label[5:]] = {key: pool(st, key) for key in keys}
fin = {}
for b in sim['battles']: fin[b['result']['finish']] = fin.get(b['result']['finish'], 0) + 1
dur = sorted(b['result']['t'] for b in sim['battles'])
print(f"\nsim finishes over {len(sim['battles'])} battles: {fin}; duration median {dur[len(dur) // 2]:.1f} s (range {dur[0]:.1f}-{dur[-1]:.1f})")
report['sim_finishes'] = fin; report['sim_duration_median'] = dur[len(dur) // 2]
if a.out: json.dump(report, open(a.out, 'w'), indent=1)

if a.plot:
    from PIL import Image, ImageDraw
    R = 0.1825; size = 560; S = size / 0.42
    def panel(title, rows, cols):
        im = Image.new('RGB', (size, size + 26), (250, 250, 248)); d = ImageDraw.Draw(im)
        P = lambda x, y: (size / 2 + x * S, 26 + size / 2 - y * S)
        d.ellipse([*P(-R, R), *P(R, -R)], outline=(40, 150, 80), width=3)
        d.ellipse([*P(-0.105, 0.105), *P(0.105, -0.105)], outline=(205, 205, 205))
        for k in range(2):
            pts = [P(r[1 + 3 * k], r[2 + 3 * k]) for r in rows if r[1 + 3 * k] is not None]
            if len(pts) > 1: d.line(pts, fill=cols[k], width=2)
        d.text((8, 6), title, fill=(0, 0, 0))
        return im
    cols = [(30, 99, 224), (200, 150, 0)]
    best = min(long or sim['battles'], key=lambda b: abs(b['result']['t'] - (reals[0]['rows'][-1][0] - reals[0]['rows'][0][0])))
    panels = [panel(f"real: {os.path.basename(a.real[i])}", reals[i]['rows'], cols) for i in range(min(2, len(reals)))]
    panels.append(panel(f"sim seed {best['seed']} ({best['result']['finish']}, {best['result']['t']:.1f} s)", best['rows'], cols))
    sheet = Image.new('RGB', (size * len(panels), size + 26), (255, 255, 255))
    for i, p in enumerate(panels): sheet.paste(p, (i * size, 0))
    sheet.save(a.plot)
