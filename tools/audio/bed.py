"""The steady sound under a recording: a low-percentile spectrum over time,
which drops hits and (mostly) speech and keeps what sounds continuously.
usage: python3 -I tools/audio/bed.py file.wav t0 t1 [slice_s=2] [pct=20]
Prints third-octave levels (dB re full scale, per band) for each slice."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from feat import *

THIRD = [100 * 2 ** (i / 3) for i in range(0, 23)]  # 100 Hz .. 16 kHz


def bed_spectrum(seg, sr, pct=20, win=2048, hop=512):
    S, f, _ = stft(seg, sr, win, hop)
    P = np.percentile(S ** 2, pct, axis=0) / (np.sum(np.hanning(win) ** 2) * win / 2)  # ~ power per bin, re full-scale sine
    return P, f


def third_levels(P, f):
    return [float(10 * np.log10(np.sum(P[(f >= c / 2 ** (1 / 6)) & (f < c * 2 ** (1 / 6))]) + 1e-20)) for c in THIRD]


def describe(P, f):
    lv = third_levels(P, f)
    tot = 10 * np.log10(np.sum(P[(f >= 90) & (f <= 17000)]) + 1e-20)
    return lv, float(tot), centroid(P, f, 150, 16000)


if __name__ == '__main__':
    path, t0, t1 = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
    sl = float(sys.argv[4]) if len(sys.argv) > 4 else 2.0
    pct = float(sys.argv[5]) if len(sys.argv) > 5 else 20
    x, sr = read_wav(path)
    print('#  t0-t1    total  cent |', ' '.join(f'{c:5.0f}' for c in THIRD))
    t = t0
    while t < t1 - 0.3:
        seg = x[int(t * sr):int(min(t + sl, t1) * sr)]
        P, f = bed_spectrum(seg, sr, pct)
        lv, tot, c = describe(P, f)
        print(f'{t:6.1f}-{min(t + sl, t1):6.1f} {tot:6.1f} {c:5.0f} |', ' '.join(f'{v:5.0f}' for v in lv))
        t += sl
