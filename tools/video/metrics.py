"""Motion statistics from position traces (tracked video or simulation).

A trace row is [t, x1, y1, n1, x2, y2, n2] in metres; x or y may be null when
a top was not found in that frame. Speeds are taken over a short window so
tracking jitter does not read as motion.
"""
import math

R_RAIL = 0.1825

def series(rows, k):
    return [(r[0], r[1 + 3 * k], r[2 + 3 * k]) for r in rows if r[1 + 3 * k] is not None]

def stats(rows, k, fps, window=3):
    s = series(rows, k)
    if len(s) < window + 2:
        return None
    speeds, radii, turn, n_turn = [], [], 0.0, 0
    for i in range(window, len(s)):
        t0, x0, y0 = s[i - window]; t1, x1, y1 = s[i]
        dt = t1 - t0
        if dt <= 0 or dt > (window + 2) / fps: continue
        v = math.hypot(x1 - x0, y1 - y0) / dt
        if v < 12: speeds.append(v)  # faster than this is a tracking jump
        r = math.hypot(x1, y1); radii.append(r)
        # sign of travel around the centre: + is counter-clockwise seen from above
        if r > 0.03 and math.hypot(x0, y0) > 0.03:
            d = math.atan2(y1, x1) - math.atan2(y0, x0)
            d = (d + math.pi) % (2 * math.pi) - math.pi
            turn += d; n_turn += 1
    if not speeds: return None
    speeds.sort(); radii.sort()
    q = lambda a, p: a[min(len(a) - 1, int(p * (len(a) - 1)))]
    return {
        'frames': len(s), 'seconds': s[-1][0] - s[0][0],
        'speed_median': q(speeds, 0.5), 'speed_p90': q(speeds, 0.9), 'speed_p99': q(speeds, 0.99),
        'radius_median_mm': q(radii, 0.5) * 1000, 'radius_p90_mm': q(radii, 0.9) * 1000,
        'outer_share': sum(1 for r in radii if r > 0.15) / len(radii),
        'turns_ccw': turn / (2 * math.pi), 'ccw_rate_per_s': turn / (2 * math.pi) / max(1e-9, s[-1][0] - s[0][0]),
    }

def fmt(d):
    if not d: return 'not tracked'
    return (f"speed median {d['speed_median']:.2f} p90 {d['speed_p90']:.2f} p99 {d['speed_p99']:.2f} m/s | radius median {d['radius_median_mm']:.0f} "
            f"p90 {d['radius_p90_mm']:.0f} mm | outer {100 * d['outer_share']:.0f}% | {d['ccw_rate_per_s']:+.2f} turns/s (ccw+) over {d['seconds']:.1f}s")
