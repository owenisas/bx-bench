"""Shared audio feature helpers for measuring recordings and offline renders.
Run scripts that import this as `python3 -I tools/audio/<script>.py ...`."""
import os, site, sys, wave
sys.path.append(site.getusersitepackages())
import numpy as np


def read_wav(path):
    """mono float64 in -1..1, sample rate. 16-bit PCM or 32-bit float WAV."""
    with open(path, 'rb') as f:
        head = f.read(44)
    fmt = int.from_bytes(head[20:22], 'little')
    if fmt == 3:  # float32, written by tools/audio/render.mjs
        raw = open(path, 'rb').read()
        i = raw.find(b'data')
        ch = int.from_bytes(raw[22:24], 'little'); sr = int.from_bytes(raw[24:28], 'little')
        x = np.frombuffer(raw[i + 8:], dtype='<f4').astype(np.float64)
        return (x.reshape(-1, ch).mean(axis=1) if ch > 1 else x), sr
    w = wave.open(path, 'rb')
    sr, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
    x = np.frombuffer(w.readframes(n), dtype='<i2').astype(np.float64) / 32768
    return (x.reshape(-1, ch).mean(axis=1) if ch > 1 else x), sr


def stft(x, sr, win=1024, hop=256):
    w = np.hanning(win)
    n = 1 + max(0, (len(x) - win) // hop)
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    S = np.abs(np.fft.rfft(x[idx] * w, axis=1))
    return S, np.fft.rfftfreq(win, 1 / sr), (np.arange(n) * hop + win / 2) / sr


def db(v):
    return 20 * np.log10(np.maximum(v, 1e-12))


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)))) if len(x) else 0.0


def spectrum(x, sr, nfft=None):
    """power spectrum of a short segment (Hann), freqs"""
    n = len(x)
    nfft = nfft or int(2 ** np.ceil(np.log2(max(n, 256))))
    X = np.abs(np.fft.rfft(x * np.hanning(n), nfft)) ** 2
    return X, np.fft.rfftfreq(nfft, 1 / sr)


def welch(x, sr, win=4096):
    hop = win // 2
    w = np.hanning(win)
    n = 1 + max(0, (len(x) - win) // hop)
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    P = np.mean(np.abs(np.fft.rfft(x[idx] * w, axis=1)) ** 2, axis=0)
    return P, np.fft.rfftfreq(win, 1 / sr)


def centroid(P, f, lo=100, hi=16000):
    m = (f >= lo) & (f <= hi)
    return float(np.sum(P[m] * f[m]) / max(np.sum(P[m]), 1e-30))


def rolloff(P, f, frac=0.85, lo=100, hi=16000):
    m = (f >= lo) & (f <= hi)
    c = np.cumsum(P[m])
    return float(f[m][np.searchsorted(c, frac * c[-1])])


BANDS = [(100, 300), (300, 800), (800, 2000), (2000, 4000), (4000, 8000), (8000, 16000)]


def band_levels(P, f, bands=BANDS):
    """dB of each band's share of total power (100 Hz to 16 kHz)"""
    tot = np.sum(P[(f >= bands[0][0]) & (f <= bands[-1][1])]) + 1e-30
    return [float(10 * np.log10(np.sum(P[(f >= a) & (f < b)]) / tot + 1e-12)) for a, b in bands]


def bandpass(x, sr, lo, hi):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / sr)
    X[(f < lo) | (f > hi)] = 0
    return np.fft.irfft(X, len(x))


def envelope(x, sr, ms=2.0):
    n = max(1, int(sr * ms / 1000))
    return np.sqrt(np.convolve(x * x, np.ones(n) / n, mode='same'))


def decay_time(x, sr, drop_db=20, ms=1.5):
    """seconds from the envelope peak until it has fallen by drop_db (first crossing)"""
    e = envelope(x, sr, ms)
    p = int(np.argmax(e))
    thr = e[p] * 10 ** (-drop_db / 20)
    below = np.nonzero(e[p:] < thr)[0]
    return float(below[0] / sr) if len(below) else float((len(e) - p) / sr)


def peaks(P, f, lo=300, hi=16000, n=8, min_sep=1.06, smooth=3):
    """most prominent spectral peaks: [(freq, dB relative to strongest)]"""
    Ps = np.convolve(P, np.ones(smooth) / smooth, mode='same')
    m = (f >= lo) & (f <= hi)
    idx = np.nonzero(m)[0]
    cand = [i for i in idx[1:-1] if Ps[i] > Ps[i - 1] and Ps[i] >= Ps[i + 1]]
    cand.sort(key=lambda i: -Ps[i])
    out = []
    for i in cand:
        if all(max(f[i], f[j]) / min(f[i], f[j]) > min_sep for j in out):
            out.append(i)
        if len(out) >= n:
            break
    top = Ps[out[0]] if out else 1
    return [(float(f[i]), float(10 * np.log10(Ps[i] / top))) for i in out]
