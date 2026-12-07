"""Contact sheets for reading a battle clip: every 2.5 s with timestamps, plus
enlarged scoreboard corners at chosen times.
usage: python3 -I tools/video/survey.py CLIP_DIR            (makes sheet_N.jpg from CLIP_DIR/a.mp4)
       python3 -I tools/video/survey.py CLIP_DIR --score 50,80,97   (makes score.jpg)"""
import sys, site
sys.path.append(site.getusersitepackages())
import argparse, glob, os, subprocess
from PIL import Image, ImageDraw

ap = argparse.ArgumentParser(); ap.add_argument('dir'); ap.add_argument('--score'); ap.add_argument('--step', type=float, default=2.5)
a = ap.parse_args()
src = os.path.join(a.dir, 'a.mp4')
if a.score:
    ts = [float(t) for t in a.score.split(',')]
    tiles = []
    for t in ts:
        f = os.path.join(a.dir, f'_s_{t:.1f}.jpg')
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-ss', str(t), '-i', src, '-frames:v', '1', '-q:v', '3', f], check=True)
        im = Image.open(f).convert('RGB'); W, H = im.size; c = int(W * 0.2)
        tile = Image.new('RGB', (2 * c + 8, c)); cy = int(H * 0.08); tile.paste(im.crop((0, cy, c, cy + c)), (0, 0)); tile.paste(im.crop((W - c, cy, W, cy + c)), (c + 8, 0))
        tile = tile.resize((300, 146)); ImageDraw.Draw(tile).text((130, 2), f'{t:.0f}s', fill=(255, 255, 0)); tiles.append(tile); os.remove(f)
    cols = 5; sheet = Image.new('RGB', (cols * 300, ((len(tiles) + cols - 1) // cols) * 146))
    for i, t in enumerate(tiles): sheet.paste(t, ((i % cols) * 300, (i // cols) * 146))
    sheet.save(os.path.join(a.dir, 'score.jpg'), quality=82); print('score sheet', sheet.size)
else:
    td = os.path.join(a.dir, '_thumbs'); os.makedirs(td, exist_ok=True)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', src, '-vf', f'fps=1/{a.step},scale=200:-1', '-q:v', '5', os.path.join(td, 't_%03d.jpg')], check=True)
    fs = sorted(glob.glob(os.path.join(td, 't_*.jpg'))); cols = 10; w, h = Image.open(fs[0]).size
    for part in range(0, len(fs), 60):
        chunk = fs[part:part + 60]
        sheet = Image.new('RGB', (cols * w, ((len(chunk) + cols - 1) // cols) * h)); d = ImageDraw.Draw(sheet)
        for i, f in enumerate(chunk):
            x, y = (i % cols) * w, (i // cols) * h; sheet.paste(Image.open(f), (x, y))
            d.rectangle([x, y, x + 46, y + 12], fill=(0, 0, 0)); d.text((x + 2, y + 1), f'{(part + i) * a.step:.0f}s', fill=(255, 255, 0))
        sheet.save(os.path.join(a.dir, f'sheet_{part // 60}.jpg'), quality=70)
    for f in fs: os.remove(f)
    os.rmdir(td); print(len(fs), 'thumbs')
