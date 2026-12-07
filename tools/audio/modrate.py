"""Ratchet / tooth rate: the repetition rate of clicks inside a noisy zip.
usage: python3 -I tools/audio/modrate.py file.wav t0 t1 [win_ms=50] [lo=1500] [hi=7000]
Per window: level, spectral centroid, the strongest envelope-modulation rate
between 60 and 2500 Hz and how far it stands above the median (dB)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from feat import *


def mod_peak(seg, sr, lo=1500, hi=7000, fmin=60, fmax=2500):
    b = bandpass(seg, sr, lo, hi)
    e = np.abs(b)
    k = max(1, int(sr / 6000)); e = np.convolve(e, np.ones(k) / k, mode='same')
    e = e - np.mean(e)
    nfft = int(2 ** np.ceil(np.log2(len(e) * 4)))
    M = np.abs(np.fft.rfft(e * np.hanning(len(e)), nfft)); f = np.fft.rfftfreq(nfft, 1 / sr)
    m = (f >= fmin) & (f <= fmax)
    i = np.argmax(M[m])
    return float(f[m][i]), float(db(M[m][i] / np.median(M[m])))


if __name__ == '__main__':
    path, t0, t1 = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
    win = float(sys.argv[4]) / 1000 if len(sys.argv) > 4 else 0.05
    lo = float(sys.argv[5]) if len(sys.argv) > 5 else 1500
    hi = float(sys.argv[6]) if len(sys.argv) > 6 else 7000
    x, sr = read_wav(path)
    t = t0
    print('#    t    rms_dB  cent   rate_Hz  prom_dB')
    while t + win <= t1 + 1e-9:
        seg = x[int(t * sr):int((t + win) * sr)]
        P, f = spectrum(seg, sr)
        r, p = mod_peak(seg, sr, lo, hi)
        print(f'{t:8.3f} {db(rms(seg)):6.1f} {centroid(P, f, 300, 16000):6.0f} {r:8.0f} {p:6.1f}')
        t += win / 2
