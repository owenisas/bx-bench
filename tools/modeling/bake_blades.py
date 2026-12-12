"""Bake blade textures from near-top-view product photos.

For each blade: a flattened, centred colour texture with alpha, a data texture
(G height, B metal), a normal map from the height, a small thumbnail, the
contact outline (largest radius in each of 360 directions) and a radial colour
profile used for the blurred look at speed.

usage: python3 tools/modeling/bake_blades.py PHOTO_DIR [PHOTO_DIR ...]
Writes public/blades/*.webp, src/sim/blade_outlines.js, src/view/blade_strips.json
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# id: (photo, radius of the widest point in mm, how metal is recognised)
BLADES = {
    'dranSword': ('BX01_01@1.png', 24.25, 'grey'), 'hellsScythe': ('BX02_01@1.png', 24.0, 'grey'),
    'wizardArrow': ('BX03_01@1.png', 24.0, 'grey'), 'knightShield': ('BX04_01@1.png', 24.0, 'grey'),
    'knightLance': ('BX13_01@1.png', 23.75, 'grey'), 'sharkEdge': ('BX14_01@1.png', 24.5, 'grey'),
    'leonClaw': ('BX15_01@1.png', 24.5, 'grey'), 'rhinoHorn': ('BX19_01@1.png', 22.75, 'grey'),
    'phoenixWing': ('BX23_01@1.png', 24.75, 'painted'), 'wyvernGale': ('BX24_01@1.png', 24.0, 'grey'),
    'unicornSting': ('BX26_01@1.png', 24.0, 'grey'), 'weissTiger': ('BX33_01@1.png', 24.25, 'grey'),
    # UX-19 Bullet Griffon: the top view shows the Bullet (upper half) over the main body.
    # The main body is only photographed from the side, so its top view is drawn (see draw_griffon_body).
    'bulletGriffon': ('UX19_01@1.png', 26.0, 'grey'), 'griffonBody': ('UX19_01@1.png', 24.0, 'drawnBody'),
    # UX-20 Glory Valkyrie: white-coated metal on a white backdrop, so it is cut out along its edge instead of by colour.
    'gloryValkyrie': ('UX20_01@1.png', 25.75, 'white'), 'hellsNether': ('UX21_02@1.png', 25.0, 'grey'),
    'silverWolf': ('UX21_05@1.png', 24.5, 'painted'), 'wyvernHover': ('UX21_09@1.png', 24.5, 'grey'),
    # Added 2026-12-12: the newest releases and limited tops. Radii from kyoganken's gauge classes
    # (Sieg Superion: a fan measurement of 49.5 mm). Custom Line tops are photographed assembled.
    'siegSuperion': ('BX54_01@1.png', 24.75, 'grey'), 'lusterDragoon': ('BX52_01@1.png', 25.0, 'grey'),
    'bahamutBlitz': ('CX13_01@1.png', 25.5, 'grey'), 'bahamutBlitzB4': ('BXG64_01@1.png', 25.5, 'painted'),
    'valkyrieVolt': ('BXG65_01@1.png', 26.0, 'grey'), 'tigaRage': ('BXG70_01@1.png', 25.75, 'grey'),
}
N = 384

def blur(a, s): return np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(s)), dtype=np.float32) / 255.0

def griffon_arm(th):
    """How far the clear teal piece reaches at angle th (0..1 of the radius):
    three arms out to the ring, scooped back between them."""
    a = np.abs(((th - math.radians(95)) * 3 / (2 * math.pi) + 0.5) % 1 - 0.5) * 2  # 0 on an arm's centre line, 1 midway between arms
    return 0.60 + 0.36 * np.clip(1 - a / 0.6, 0, 1) ** 1.2

def draw_griffon_body(out_dir):
    """Top view of Bullet Griffon's main body, drawn. Takara Tomy only shows
    this half from the side. Drawn after reference photos of the real part: a
    round metal ring with teeth along its inner edge and three pairs of
    raised lugs, and a clear teal piece with three arms that reach the ring
    (a screw in each), a raised round centre and the chip (taken from the
    Bullet's baked top view; both halves carry the same chip).
    Returns the picture and a height picture (0..1)."""
    n = 640; c = (n - 1) / 2; R0 = 280.0
    jj, ii = np.meshgrid(np.arange(n), np.arange(n))
    x = (jj - c) / R0; y = -(ii - c) / R0; r = np.hypot(x, y); th = np.arctan2(y, x)
    img = np.empty((n, n, 3), np.float32); img[:] = (0.953, 0.953, 0.969)
    H = np.zeros((n, n), np.float32)
    light = np.clip(np.cos(th - 2.2), -1, 1)  # light from the upper left
    def paint(mask, rgb, h, shade=0.0):
        for k in range(3): img[..., k][mask] = (rgb[k] * (1 + shade * light))[mask]
        H[mask] = h
    # metal ring with a toothed inner edge
    teeth = 0.012 * np.sign(np.sin(th * 46))
    ring = (r >= 0.80 + teeth) & (r <= 1.0)
    paint(ring, (0.60, 0.61, 0.62), 0.62, 0.12)  # kept clearly darker than the paper so the cut-out finds the whole ring
    img[ring & (r > 0.975)] *= 1.04; img[ring & (r < 0.845)] *= 0.8
    paint((r < 0.80 + teeth) & (r >= 0.60), (0.20, 0.23, 0.24), 0.30)  # shadowed gap under the arms' scoops
    # three pairs of raised lugs on the ring, midway between the arms
    for k in range(3):
        a0 = math.radians(95 + 60 + 120 * k)
        for off in (-0.085, 0.085):
            d = np.abs((th - a0 - off + math.pi) % (2 * math.pi) - math.pi)
            paint((d < 0.06) & (r > 0.86) & (r < 0.985), (0.72, 0.73, 0.74), 0.72, 0.08)
    # clear teal piece
    arm = griffon_arm(th)
    body = r < arm
    paint(body, (0.10, 0.62, 0.70), 0.66, 0.10)
    edge = body & (r > arm - 0.035)
    paint(edge, (0.32, 0.80, 0.86), 0.66, 0.10)
    paint(r < 0.56, (0.07, 0.55, 0.64), 0.74, 0.08)   # raised round centre
    paint((r > 0.50) & (r < 0.56), (0.30, 0.78, 0.85), 0.80, 0.10)  # its rim
    paint((r > 0.30) & (r < 0.36), (0.26, 0.74, 0.82), 0.80, 0.10)  # collar round the chip
    for k in range(3):  # a screw in each arm
        a0 = math.radians(95 + 120 * k); sx, sy = 0.66 * math.cos(a0), 0.66 * math.sin(a0)
        d = np.hypot(x - sx, y - sy)
        paint(d < 0.075, (0.06, 0.46, 0.54), 0.60)
        paint(d < 0.05, (0.82, 0.84, 0.85), 0.62, 0.2)
        paint((d < 0.05) & (np.abs((x - sx) * math.cos(a0 + 0.8) + (y - sy) * math.sin(a0 + 0.8)) < 0.008), (0.35, 0.37, 0.38), 0.6)
    # chip
    chip = Image.open(os.path.join(out_dir, 'bulletGriffon_c.webp')).convert('RGB')
    cr = int(round(0.25 / 1.04 * N / 2)); k0 = N // 2  # the whole chip: 6.5 mm radius on the 26 mm Bullet
    m = int(0.58 * R0)
    chip = chip.crop((k0 - cr, k0 - cr, k0 + cr, k0 + cr)).resize((m, m), Image.LANCZOS)
    C = np.asarray(chip).astype(np.float32) / 255.0; o = int(round(c - m / 2 + 0.5))
    cj, ci = np.meshgrid(np.arange(m), np.arange(m)); inside = np.hypot(cj - (m - 1) / 2, ci - (m - 1) / 2) <= m / 2
    sub_img = img[o:o + m, o:o + m]; sub_img[inside] = C[inside]
    H[r < 0.29] = 0.78
    img = np.clip(img, 0, 1)
    out = Image.fromarray((img * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))
    return out, Image.fromarray((H * 255).astype(np.uint8))

def white_solid(im, bg):
    """Cut-out of a near-white part on a near-white backdrop: from the centre outward in every
    direction, the outermost sharp edge. The soft drop shadow has no sharp edge, so it is left out."""
    g = np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(1.0)), dtype=np.float32)
    gy, gx = np.gradient(g); G = np.hypot(gx, gy)
    d = np.abs(np.asarray(im).astype(np.int16) - bg).max(-1)
    ys, xs = np.nonzero(d > 60); cx, cy = float(np.median(xs)), float(np.median(ys))
    hgt, wid = G.shape; far = int(min(cx, cy, wid - cx, hgt - cy)) - 2
    th = np.radians(np.arange(720) / 2)
    for _ in range(3):
        R = np.zeros(720)
        for k in range(720):
            for r in range(far, 40, -1):
                x = int(round(cx + r * math.cos(th[k]))); y = int(round(cy - r * math.sin(th[k])))
                if 0 <= x < wid and 0 <= y < hgt and G[y, x] > 3.0 and d[y, x] > 3: R[k] = r; break
        px, py = cx + R * np.cos(th), cy - R * np.sin(th)
        cx, cy = (px.max() + px.min()) / 2, (py.max() + py.min()) / 2
    R = np.array([np.median(R[(np.arange(-4, 5) + i) % 720]) for i in range(720)]) - 2.5  # the blurred edge reads a little wide
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).polygon([(cx + R[i] * math.cos(th[i]), cy - R[i] * math.sin(th[i])) for i in range(720)], fill=255)
    return np.asarray(m) > 127

def bake(bid, photo, radius_mm, mode, out_dir):
    him = None
    if mode == 'drawnBody': im, him = draw_griffon_body(out_dir); mode = 'grey'
    else: im = Image.open(photo).convert('RGB')
    A = np.asarray(im).astype(np.int16)
    bg = np.median(A[:12, :12].reshape(-1, 3), axis=0)
    dist = np.abs(A - bg).max(-1)
    f = A.astype(np.float32) / 255.0; mx = f.max(-1); mn = f.min(-1); S = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    obj = (dist > 46) | (S > 0.25)
    m = Image.fromarray((obj * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))
    fl = m.copy(); ImageDraw.floodfill(fl, (0, 0), 128)
    solid_im = Image.fromarray(((np.asarray(fl) != 128) * 255).astype(np.uint8)).copy()
    ys, xs = np.nonzero(np.asarray(solid_im)); cy0, cx0 = int(np.median(ys)), int(np.median(xs))
    if mode == 'white':
        solid = white_solid(im, bg); mode = 'painted'
    elif solid_im.getpixel((cx0, cy0)) == 255:
        ImageDraw.floodfill(solid_im, (cx0, cy0), 77)  # keep only the blob under the centre
        solid = np.asarray(solid_im) == 77
    else:
        solid = np.asarray(solid_im) == 255
    ys, xs = np.nonzero(solid); cx, cy = xs.mean(), ys.mean()
    rr = np.hypot(xs - cx, ys - cy); R = np.percentile(rr, 99.8)
    half = R * 1.04
    box = (cx - half, cy - half, cx + half, cy + half)
    col = im.crop(tuple(int(round(v)) for v in box)).resize((N, N), Image.LANCZOS)
    sol = Image.fromarray((solid * 255).astype(np.uint8)).crop(tuple(int(round(v)) for v in box)).resize((N, N), Image.BILINEAR)
    C = np.asarray(col).astype(np.float32) / 255.0; Sm = np.asarray(sol, dtype=np.float32) / 255.0
    mx = C.max(-1); mn = C.min(-1); sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    jj, ii = np.meshgrid(np.arange(N), np.arange(N)); c = (N - 1) / 2
    rad = np.hypot(jj - c, ii - c) / (N / 2) * 1.04  # 1.0 at the blade's outer radius
    if mode == 'painted': metal = ((rad > (0.6 if bid == 'gloryValkyrie' else 0.5)) & (Sm > 0.5)).astype(np.float32)
    else: metal = ((sat < 0.30) & (mx > 0.25) & (Sm > 0.5) & (rad > 0.36)).astype(np.float32)
    metal = np.asarray(Image.fromarray((metal * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)), dtype=np.float32) / 255.0
    edge = np.clip((blur(Sm, 3.0) - 0.5) / 0.32, 0, 1)
    # Height in tiers. A blade is not one slab: the metal has a lower level that carries the full
    # outline (the blades that strike) and an upper deck set in from the edge, and the plastic sits
    # lower still. One top view cannot give true heights, so the tiers are built from the outline:
    # the deck is the metal further than 2 mm from any edge of the silhouette. The broad shading of
    # the photo (lit from above, so recesses are darker) adds a gentle relief on top.
    px_mm = (N / 2 / 1.04) / radius_mm
    k = 2 * int(round(2.0 * px_mm)) + 1
    inner = np.asarray(Image.fromarray(((Sm > 0.5) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(k)), dtype=np.float32) / 255.0
    lum = 0.299 * C[..., 0] + 0.587 * C[..., 1] + 0.114 * C[..., 2]
    broad = blur(lum, 6.0)
    solid_m = Sm > 0.5
    is_metal = (metal > 0.5) & solid_m
    def shade(mask):
        if mask.sum() < 50: return np.zeros_like(lum)
        a, b2 = np.percentile(broad[mask], [10, 90])
        return np.clip((broad - a) / max(b2 - a, 1e-3), 0, 1) - 0.5
    deck = blur(inner, 1.2)
    h_metal = 0.66 + 0.28 * deck + 0.035 * shade(is_metal)
    h_plastic = 0.46 + 0.04 * shade(solid_m & ~is_metal)
    h = np.where(is_metal, h_metal, h_plastic).astype(np.float32)
    h = blur(h, 0.9)  # a short ramp between levels, so each step reads as a bevelled edge
    chip = np.clip((0.30 - rad) / 0.02, 0, 1)
    h = h * (1 - chip) + 0.80 * chip
    hooks = ((sat < 0.30) & (mx > 0.3) & (rad < 0.36) & (rad > 0.2) & (Sm > 0.5)).astype(np.float32)  # launcher hook tabs
    h = np.maximum(h, 0.9 * blur(hooks, 1.2))
    if bid == 'bulletGriffon':  # its plastic cap rises as a dome above the metal ring, unlike the Basic Line blades
        h = np.where(blur(metal, 1.6) > 0.5, 0.44, np.clip(0.60 + 0.40 * (1 - rad / 0.72), 0.5, 1.0)).astype(np.float32)
        h = blur(h, 1.2)
    if him is not None: h = np.asarray(him.crop(tuple(int(round(v)) for v in box)).resize((N, N), Image.BILINEAR), dtype=np.float32) / 255.0
    H = np.clip(h * edge, 0, 1) * (Sm > 0.35)
    # normal map from the height field
    gy, gx = np.gradient(blur(H, 1.0)); k = 3.2
    nx, ny, nz = -gx * k, gy * k, np.ones_like(H)  # image y runs down, texture v runs up
    nl = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack([(nx / nl * 0.5 + 0.5), (ny / nl * 0.5 + 0.5), (nz / nl * 0.5 + 0.5)], -1)
    alpha = (Sm > 0.5).astype(np.float32)
    rgba = np.dstack([C, blur(alpha, 0.7)])
    Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA').save(os.path.join(out_dir, f'{bid}_c.webp'), quality=92, method=6)
    mt = np.clip(blur(np.maximum(metal, hooks), 1.0), 0, 1)
    data = np.dstack([mt, H, mt])  # G = height (read as alpha), B = metalness, as three.js samples them
    Image.fromarray((data * 255).astype(np.uint8), 'RGB').save(os.path.join(out_dir, f'{bid}_d.webp'), lossless=True, method=6)  # exact: it is the cut-out
    Image.fromarray((normal * 255).astype(np.uint8), 'RGB').save(os.path.join(out_dir, f'{bid}_n.webp'), quality=90, method=6)
    Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA').resize((112, 112), Image.LANCZOS).save(os.path.join(out_dir, f'{bid}_t.webp'), quality=88)
    # contact outline, 3 degree steps, angle measured counter-clockwise from +x seen from above
    ang = np.degrees(np.arctan2(-(ii - c), jj - c)) % 360
    inside = Sm > 0.5
    prof = []
    for kdeg in range(360):  # every degree: fine enough to keep the flanks of the blade's teeth
        d = np.abs((ang - kdeg + 180) % 360 - 180) < 0.75
        r = rad[d & inside]
        prof.append(float(r.max() if r.size else 0.9))
    # radius_mm is the part's widest point (what a gauge plate measures), so the widest traced direction maps to it
    widest = max(prof); prof = [round(v / widest * radius_mm, 2) for v in prof]
    # radial colour profile (what the eye sees when it spins)
    strip = []
    for b in range(64):
        ring = (rad >= b / 64) & (rad < (b + 1) / 64)
        if not ring.any(): strip.append([0, 0, 0, 0]); continue
        cov = float(inside[ring].mean())
        sel = ring & inside
        rgb = C[sel].mean(0) if sel.any() else np.zeros(3)
        strip.append([round(float(v), 3) for v in rgb] + [round(cov, 3)])
    # dominant plastic colour: saturated pixels away from the chip
    psel = (sat > 0.45) & (Sm > 0.5) & (rad > 0.32)
    plastic = C[psel].mean(0) if psel.sum() > 200 else C[(Sm > 0.5)].mean(0)
    msel = metal > 0.5
    metal_rgb = C[msel].mean(0) if msel.any() else np.array([0.7, 0.72, 0.75])
    hexc = lambda v: '#%02x%02x%02x' % tuple(int(max(0, min(1, x)) * 255) for x in v)
    print(f'{bid:13s} R={R:.0f}px outline {min(prof):.1f}-{max(prof):.1f} mm, metal share {float(metal[inside].mean()):.2f}, plastic {hexc(plastic)}')
    return prof, strip, hexc(plastic), hexc(metal_rgb), round(1.04 / widest, 4)

def main():
    srcs = sys.argv[1:]; out_dir = 'public/blades'; os.makedirs(out_dir, exist_ok=True)
    outlines, view = {}, {}
    for bid, (photo, rmm, mode) in BLADES.items():
        path = next((os.path.join(d, photo) for d in srcs if os.path.exists(os.path.join(d, photo))), None)
        if not path: print(f'{bid}: {photo} not found, skipped'); continue
        prof, strip, plastic, metal, half = bake(bid, path, rmm, mode, out_dir)
        outlines[bid] = prof; view[bid] = {'strip': strip, 'plastic': plastic, 'metal': metal, 'half': half}  # half: texture half-width over the nominal radius
    with open('src/sim/blade_outlines.js', 'w') as f:
        f.write('// Generated by tools/modeling/bake_blades.py from top-view product photos.\n// Largest radius of each blade in millimetres, every degree, counter-clockwise from +x seen from above.\nexport const BLADE_OUTLINES = ' + json.dumps(outlines) + ';\n')
    json.dump(view, open('src/view/blade_strips.json', 'w'))

if __name__ == '__main__':
    main()
