"""Bake face textures for the parts between blade and bit from product photos.

Ratchets are photographed from about 30 degrees off the vertical. The cut-out
is flattened by undoing that squash (the silhouette of a part with three or
more equal sides is as wide as it is tall when seen from straight above), so
the result reads as a top view. Undersides photographed straight on are only
cut out and centred.

For each part: public/faces/<id>.webp (colour with alpha, the part's widest
point at 1/1.04 of the half width), and in src/view/face_data.json its outline
(largest radius in each of 120 directions, widest = 1) and main colour.
Outlines listed in PHYSICS also go to src/sim/face_outlines.js in millimetres.

usage: python3 tools/modeling/bake_faces.py PHOTO_ROOT   (the research scratch folder)
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

N = 256
# id: (photo under PHOTO_ROOT, how it is cut out, options)
FACES = {
    'r3-60': ('parts/BX01_03@1.png', 'tilted', {}), 'r4-60': ('parts/BX02_03@1.png', 'tilted', {}),
    'r5-60': ('parts/BX15_03@1.png', 'tilted', {}), 'r9-60': ('parts/BX23_03@1.png', 'tilted', {}),
    'r3-80': ('parts/BX04_03@1.png', 'tilted', {}), 'r4-80': ('parts/BX03_03@1.png', 'tilted', {}),
    # no product photo of a 5-80 on file: the 5-60's, tinted to the colour the 5-80 is drawn in
    'r5-80': ('parts/BX15_03@1.png', 'tilted', {'tint': (0.42, 0.31, 0.69)}),
    'r9-70': ('ux21/UX21_07@1.png', 'tilted', {}), 'r8-80': ('ux21/UX21_11@1.png', 'tilted', {'white': True}),
    # added 2026-12-12 from the new products' pages; no 4-70 photo on file, so the 4-60's, tinted
    'r6-60': ('new2026/bx52/BX52_03@1.png', 'tilted', {}), 'r0-70': ('new2026/bx54/BX54_03@1.png', 'tilted', {}),
    'r1-50': ('new2026/cx13/CX13_07@1.png', 'tilted', {}), 'r4-70': ('parts/BX02_03@1.png', 'tilted', {'tint': (0.54, 0.13, 0.19)}),
    # undersides photographed straight on (kyoganken): Glory Valkyrie's gold lower part, Bullet Griffon's main body
    # They are mirrored first, so that everything is stored as seen from above.
    'gloryBase': ('ux20/kyo/14.jpg', 'flat', {'hue': 'gold', 'under': True}), 'griffonUnder': ('ux19/kyo/big_28.jpg', 'flat', {'under': True}),
}
PHYSICS = {'gloryBase': 25.0}  # widest point in mm

def solid_mask(im, opt):
    A = np.asarray(im).astype(np.int16)
    bg = np.median(A[:12, :12].reshape(-1, 3), axis=0)
    dist = np.abs(A - bg).max(-1)
    f = A.astype(np.float32) / 255.0; mx = f.max(-1); mn = f.min(-1); S = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    if opt.get('hue') == 'gold':  # only the gold part, not the white ring behind it
        obj = (S > 0.28) & (f[..., 0] > f[..., 2] + 0.08)
    elif opt.get('white'):  # a white part on the white backdrop: anything with an edge or a tint, grown together
        g = np.asarray(im.convert('L').filter(ImageFilter.GaussianBlur(1.0)), dtype=np.float32)
        gy, gx = np.gradient(g); obj = (np.hypot(gx, gy) > 2.5) | (dist > 30) | (S > 0.2)
    else:
        obj = (dist > 40) | (S > 0.25)
    k = 15 if opt.get('white') or opt.get('hue') else 7
    m = Image.fromarray((obj * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.MinFilter(k))
    fl = m.copy(); ImageDraw.floodfill(fl, (0, 0), 128)
    solid = np.asarray(fl) != 128
    # keep the blob nearest the middle of the picture
    lab = Image.fromarray((solid * 255).astype(np.uint8)).copy()  # a copy: the array-backed image cannot be drawn on
    ys, xs = np.nonzero(solid); cx, cy = int(np.median(xs)), int(np.median(ys))
    if lab.getpixel((cx, cy)) == 255:
        ImageDraw.floodfill(lab, (cx, cy), 77); solid = np.asarray(lab) == 77
    return solid

def find_hole(C, Sm, bg):
    """The hole the bit goes through: the patch of backdrop showing nearest the middle. Returns a mask or None."""
    n = C.shape[0]; jj, ii = np.meshgrid(np.arange(n), np.arange(n)); cc = (n - 1) / 2
    rad = np.hypot(jj - cc, ii - cc) / (n / 2)
    d = np.abs(C * 255 - bg).max(-1)
    cand = (d < 26) & (rad < 0.5) & (Sm > 0.5)
    if not cand.any(): return None
    m = Image.fromarray((cand * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3)).copy()
    A = np.asarray(m); ys, xs = np.nonzero(A)
    if not len(xs): return None
    k = np.argmin((xs - cc) ** 2 + (ys - cc) ** 2)
    ImageDraw.floodfill(m, (int(xs[k]), int(ys[k])), 77)
    hole = np.asarray(m) == 77
    share = hole.sum() / (math.pi * (n / 2) ** 2)
    return hole if 0.006 < share < 0.09 else None

def bake(fid, path, how, opt, out_dir):
    im = Image.open(path).convert('RGB')
    if opt.get('under'): im = ImageOps.mirror(im)
    bg = np.median(np.asarray(im)[:12, :12].reshape(-1, 3), axis=0)
    solid = solid_mask(im, opt)
    ys, xs = np.nonzero(solid); c = np.array([xs.mean(), ys.mean()])
    if how == 'tilted':
        P = np.stack([xs - c[0], ys - c[1]], 1)
        w, V = np.linalg.eigh(P.T @ P / len(P))
        M = V @ np.diag(np.sqrt(w)) @ V.T / np.sqrt(w.max())  # what the tilt did to a circle
        ratio = math.sqrt(w.min() / w.max())
    else:
        M = np.eye(2); ratio = 1.0
    hole = None
    for attempt in range(2):  # second pass: centred on the hole the bit goes through, if one was found
        P = np.stack([xs - c[0], ys - c[1]], 1)
        R = np.sqrt(((P @ np.linalg.inv(M).T) ** 2).sum(1)).max() * 1.04
        a = M * (2 * R / N); off = c - a @ np.array([N / 2, N / 2])
        coef = (a[0, 0], a[0, 1], off[0], a[1, 0], a[1, 1], off[1])
        col = im.transform((N, N), Image.AFFINE, coef, resample=Image.BICUBIC)
        msk = Image.fromarray((solid * 255).astype(np.uint8)).transform((N, N), Image.AFFINE, coef, resample=Image.BILINEAR).filter(ImageFilter.GaussianBlur(0.8))
        C = np.asarray(col).astype(np.float32) / 255.0; Sm = np.asarray(msk, dtype=np.float32) / 255.0
        # Off by default: in a tilted photo only a crescent of the hole shows, which centres the part badly.
        # The model covers the middle with the collar the bit passes through instead.
        hole = find_hole(C, Sm, bg) if opt.get('hole', False) else None
        if hole is None or attempt: break
        hy, hx = np.nonzero(hole); c = a @ np.array([hx.mean(), hy.mean()]) + off
    if 'tint' in opt:  # the dark shell takes the tint, the middle stays a frosted grey
        n = C.shape[0]; jj, ii = np.meshgrid(np.arange(n), np.arange(n)); rr = np.hypot(jj - (n - 1) / 2, ii - (n - 1) / 2) / (n / 2) * 1.04
        L = C.mean(-1, keepdims=True); t = np.array(opt['tint'], np.float32)
        core = np.clip((0.66 - rr) / 0.04, 0, 1)[..., None]
        C = np.clip(t * (0.55 + 1.5 * L), 0, 1) * (1 - core) + np.clip(0.5 + 0.75 * C, 0, 1) * core
    if hole is not None:
        hm = np.asarray(Image.fromarray((hole * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0
        Sm = Sm * (1 - hm)
    rgba = np.dstack([C, Sm])
    Image.fromarray((np.clip(rgba, 0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(out_dir, f'{fid}.webp'), quality=88, method=6)
    jj, ii = np.meshgrid(np.arange(N), np.arange(N)); cc = (N - 1) / 2
    rad = np.hypot(jj - cc, ii - cc) / (N / 2) * 1.04
    ang = np.degrees(np.arctan2(-(ii - cc), jj - cc)) % 360
    inside = np.asarray(msk, dtype=np.float32) / 255.0 > 0.5; prof = []
    for k in range(120):
        d = np.abs((ang - k * 3 + 180) % 360 - 180) < 1.6
        r = rad[d & inside]; prof.append(float(r.max() if r.size else 0.9))
    widest = max(prof); prof = [round(v / widest, 4) for v in prof]
    # main colour: the outer third of the part, where the coloured shell is
    sel = inside & (rad > 0.72)
    rgb = np.median(C[sel], axis=0) if sel.sum() > 50 else C[inside].mean(0)
    hexc = '#%02x%02x%02x' % tuple(int(max(0, min(1, x)) * 255) for x in rgb)
    hr = math.sqrt(hole.sum() / math.pi) / (N / 2) * 1.04 / widest if hole is not None else 0
    print(f'{fid:13s} {how:6s} squash {ratio:.3f} outline {min(prof):.2f}-1.00 colour {hexc} hole {hr:.2f}')
    return {'outline': prof, 'color': hexc, 'half': round(1.04 / widest, 4), 'hole': round(hr, 3)}

def main():
    root = sys.argv[1]; out_dir = 'public/faces'; os.makedirs(out_dir, exist_ok=True)
    data = {}
    for fid, (photo, how, opt) in FACES.items():
        path = os.path.join(root, photo)
        if not os.path.exists(path): print(f'{fid}: {photo} not found, skipped'); continue
        data[fid] = bake(fid, path, how, opt, out_dir)
    json.dump(data, open('src/view/face_data.json', 'w'))
    phys = {k: [round(v * mm, 2) for v in data[k]['outline']] for k, mm in PHYSICS.items() if k in data}
    with open('src/sim/face_outlines.js', 'w') as f:
        f.write('// Generated by tools/modeling/bake_faces.py from photos of the parts.\n// Largest radius in millimetres, every 3 degrees, counter-clockwise from +x seen from the side the photo was taken.\nexport const FACE_OUTLINES = ' + json.dumps(phys) + ';\n')

if __name__ == '__main__':
    main()
