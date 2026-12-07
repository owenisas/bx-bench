"""List impact onsets in a recording, with the features of each.
usage: python3 -I tools/audio/onsets.py file.wav t0 t1 [min_db_over_floor=14]
Onsets come from the 7-20 kHz band, where speech has little energy."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from feat import *

path, t0, t1 = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
thr_db = float(sys.argv[4]) if len(sys.argv) > 4 else 14
x, sr = read_wav(path)
seg = x[int(t0 * sr):int(t1 * sr)]
hf = bandpass(seg, sr, 7000, 20000)
e = envelope(hf, sr, 1.0)
hop = int(sr * 0.001)
ed = db(e[::hop])
floor = np.median(ed)
on = []
i = 5
while i < len(ed) - 1:
    if ed[i] > floor + thr_db and ed[i] - ed[i - 4] > 8:
        j = i + int(np.argmax(ed[i:i + 6]))
        on.append(j); i = j + 40
    else:
        i += 1
print(f'# {path} {t0}-{t1}s  hf floor {floor:.1f} dB  onsets {len(on)}')
print('#   t      pk_dB  hfpk   cent  roll85  t20ms  bands(100-300,300-800,.8-2k,2-4k,4-8k,8-16k)   peaks')
for j in on:
    s = j * hop
    a = seg[max(0, s - int(0.003 * sr)):s + int(0.12 * sr)]
    pre = seg[max(0, s - int(0.06 * sr)):max(1, s - int(0.006 * sr))]
    w = seg[max(0, s - int(0.002 * sr)):s + int(0.022 * sr)]
    P, f = spectrum(w, sr, 2048)
    if len(pre) > 256:
        Pp, _ = spectrum(pre[-len(w):], sr, 2048)
        P = np.maximum(P - Pp, P * 0.05)
    pk = peaks(P, f, 700, 16000, 6)
    print(f'{t0 + s / sr:8.3f} {db(np.max(np.abs(a))):6.1f} {ed[j]:6.1f} {centroid(P, f):6.0f} {rolloff(P, f):6.0f} {decay_time(a, sr) * 1000:6.1f}  '
          + ' '.join(f'{b:5.1f}' for b in band_levels(P, f)) + '   ' + ' '.join(f'{p[0]:.0f}({p[1]:.0f})' for p in pk))
