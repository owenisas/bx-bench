"""Measure impact transients: in a recording (onsets found in the 7-20 kHz band,
kept only where nothing else is sounding just before) or in an offline render.
usage: python3 -I tools/audio/hits.py file.wav [t0 t1]... [--all] [--json out.json] [--quiet]
Per hit: peak level, spectral centroid and band shares of the first 25 ms,
time to fall 20 dB per band, the strongest ring peaks 4-45 ms after the onset."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from feat import *

DEC_BANDS = [(150, 700), (700, 2000), (2000, 4000), (4000, 8000), (8000, 16000)]


def find_onsets(seg, sr, thr_db=14, gap_ms=45):
    hf = bandpass(seg, sr, 7000, 20000)
    hop = int(sr * 0.001)
    ed = db(envelope(hf, sr, 1.0)[::hop])
    floor = np.median(ed)
    on, i = [], 5
    while i < len(ed) - 1:
        if ed[i] > floor + thr_db and ed[i] - ed[i - 4] > 8:
            j = i + int(np.argmax(ed[i:i + 6]))
            on.append(j * hop); i = j + gap_ms
        else:
            i += 1
    return on


def hit_features(seg, sr, s):
    """s = sample index of the onset"""
    n = lambda ms: int(sr * ms / 1000)
    a = seg[max(0, s - n(3)):s + n(160)]
    pre = seg[max(0, s - n(60)):max(1, s - n(6))]
    w = seg[max(0, s - n(2)):s + n(23)]
    P, f = spectrum(w, sr, 2048)
    out = {'peak_db': float(db(np.max(np.abs(a[:n(40)])))), 'pre_db': float(db(rms(pre))) if len(pre) > 64 else -120.0,
           'rms25_db': float(db(rms(w))), 'centroid': centroid(P, f), 'rolloff85': rolloff(P, f), 'bands': band_levels(P, f)}
    out['t20'] = [decay_time(bandpass(a, sr, lo, hi), sr) * 1000 for lo, hi in DEC_BANDS]
    out['t20_all'] = decay_time(a, sr) * 1000
    ring = seg[s + n(4):s + n(45)]
    if len(ring) >= n(30):
        Pr, fr = spectrum(ring, sr, 4096)
        out['ring_peaks'] = peaks(Pr, fr, 1200, 14000, 6, 1.08)
        out['ring_centroid'] = centroid(Pr, fr)
        # how tonal the ring is: flatness 0 dB = noise, very negative = a few pure tones; crest = strongest bin over the mean
        m = (fr >= 2000) & (fr <= 12000); Pm = np.convolve(Pr, np.ones(3) / 3, mode='same')[m] + 1e-30
        out['flatness'] = float(10 * np.log10(np.exp(np.mean(np.log(Pm))) / np.mean(Pm)))
        out['crest'] = float(10 * np.log10(np.max(Pm) / np.mean(Pm)))
        # late energy: 30-80 ms after the onset against the first 25 ms (dB)
        late = seg[s + n(30):s + n(80)]
        out['late_db'] = float(db(rms(late)) - db(rms(w))) if len(late) > n(40) else -99.0
    else:
        out['ring_peaks'] = []; out['ring_centroid'] = 0.0; out['flatness'] = out['crest'] = 0.0; out['late_db'] = -99.0
    return out


def summarise(hs, label=''):
    if not hs:
        print(label, 'no hits'); return {}
    med = lambda k: float(np.median([h[k] for h in hs]))
    q = lambda k, p: float(np.percentile([h[k] for h in hs], p))
    bands = np.median(np.array([h['bands'] for h in hs]), axis=0)
    t20 = np.median(np.array([h['t20'] for h in hs]), axis=0)
    print(f'{label} n={len(hs)}  peak dB q10/50/90 {q("peak_db", 10):.1f}/{med("peak_db"):.1f}/{q("peak_db", 90):.1f}'
          f'  centroid q25/50/75 {q("centroid", 25):.0f}/{med("centroid"):.0f}/{q("centroid", 75):.0f} Hz  rolloff85 {med("rolloff85"):.0f} Hz')
    print('   band share dB (100-300, 300-800, 0.8-2k, 2-4k, 4-8k, 8-16k):', ' '.join(f'{b:.1f}' for b in bands))
    print('   t20 ms (150-700, 0.7-2k, 2-4k, 4-8k, 8-16k):', ' '.join(f'{b:.1f}' for b in t20), f' all {med("t20_all"):.1f}   ring centroid {med("ring_centroid"):.0f} Hz')
    return {'n': len(hs), 'peak_db': [q('peak_db', 10), med('peak_db'), q('peak_db', 90)], 'centroid': med('centroid'), 'bands': bands.tolist(), 't20': t20.tolist(), 't20_all': med('t20_all')}


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    keep_all = '--all' in sys.argv; quiet = '--quiet' in sys.argv
    x, sr = read_wav(args[0])
    ranges = [(float(args[i]), float(args[i + 1])) for i in range(1, len(args) - 1, 2)] or [(0, len(x) / sr)]
    hs = []
    for t0, t1 in ranges:
        seg = x[int(t0 * sr):int(t1 * sr)]
        for s in find_onsets(seg, sr):
            h = hit_features(seg, sr, s); h['t'] = t0 + s / sr
            # clean = nothing loud just before, and no voice under it (little energy below 800 Hz)
            h['clean'] = h['peak_db'] - h['pre_db'] > 22
            if keep_all or h['clean']:
                hs.append(h)
    if not quiet:
        for h in hs:
            print(f'{h["t"]:8.3f} pk {h["peak_db"]:6.1f} pre {h["pre_db"]:6.1f} cent {h["centroid"]:6.0f} t20 {h["t20_all"]:5.1f} [' + ' '.join(f'{v:4.0f}' for v in h['t20']) + '] bands ' + ' '.join(f'{b:5.1f}' for b in h['bands'])
                  + '  ring ' + ' '.join(f'{p[0]:.0f}({p[1]:.0f})' for p in h['ring_peaks'][:5]))
    summarise(hs, os.path.basename(args[0]))
    if '--json' in sys.argv:
        json.dump(hs, open(sys.argv[sys.argv.index('--json') + 1], 'w'))
