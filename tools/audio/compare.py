"""Measure the offline renders (tools/audio/render.mjs) with the same code that
measured the recordings, and print them beside the recorded figures.
usage: python3 -I tools/audio/compare.py [render_dir=scratch/audio/render]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from feat import *
from hits import hit_features, DEC_BANDS
from bed import THIRD, third_levels
from modrate import mod_peak

D = sys.argv[1] if len(sys.argv) > 1 else 'scratch/audio/render'
load = lambda n: read_wav(os.path.join(D, n + '.wav'))
f1 = lambda v: ' '.join(f'{x:6.1f}' for x in v)

# --- what the recordings measured (three phone clips; see the report) -----------
REF_HIT = {  # 24 voice-free blade-on-blade transients, split into thirds by level
    'soft': dict(centroid=5476, hf=-10.3, t20=33), 'mid': dict(centroid=6673, hf=-5.3, t20=29), 'hard': dict(centroid=7712, hf=-3.9, t20=40),
    'all': dict(centroid=(5389, 7144, 7828), bands=[-17.9, -16.4, -17.8, -7.4, -3.9, -4.8], t20=[18, 21, 26, 31, 43], t20_all=(27, 38, 52), peak_range=14.5)}
REF_BED = {  # voice-free, hit-free windows; third-octave dB relative to the 1.6-6.4 kHz mean
    'start': dict(centroid=2272, shape={400: -7, 800: -7, 1270: -8, 2016: 1, 3200: -1, 5080: 1, 8063: -14}), 'late': dict(centroid=1524, drop_db=(6, 12))}


def hit_set(name, n=10, gap=0.3):
    x, sr = load(name)
    hs = []
    for i in range(n):
        a, b = int((0.005 + i * gap) * sr), int((0.005 + (i + 1) * gap) * sr)
        seg = x[a:b]
        s = int(np.argmax(envelope(seg, sr, 0.5) > 0.25 * np.max(np.abs(seg))))
        seg = np.concatenate([np.zeros(int(0.07 * sr)), seg]); s += int(0.07 * sr)
        hs.append(hit_features(seg, sr, s))
    med = lambda k: float(np.median([h[k] for h in hs]))
    return dict(peak=med('peak_db'), rms25=med('rms25_db'), centroid=med('centroid'), bands=np.median([h['bands'] for h in hs], axis=0), t20=np.median([h['t20'] for h in hs], axis=0), t20_all=med('t20_all'), flat=med('flatness'), crest=med('crest'), late=med('late_db'),
                peaks=sorted(p[0] for h in hs for p in h['ring_peaks'][:4]))


print('== HITS (blade on blade) ==  recorded: centroid q25/50/75 5389/7144/7828 Hz; band share dB (100-300, 300-800, .8-2k, 2-4k, 4-8k, 8-16k) -17.9 -16.4 -17.8 -7.4 -3.9 -4.8;')
print('   t20 ms per band (150-700, .7-2k, 2-4k, 4-8k, 8-16k) 18 21 26 31 43; t20 overall q25/50/75 27/38/52; soft/mid/hard thirds: centroid 5476/6673/7712 Hz, 8-16k share -10.3/-5.3/-3.9 dB, peak q10..q90 spread 14.5 dB')
print('   render        peak   rms25  centroid | band share dB                             | t20 ms per band                    | t20 all | ring flatness, crest, late dB')
H = {}
for nm in ('hit_touch', 'hit_soft', 'hit_mid', 'hit_firm', 'hit_hard', 'hit_max', 'hit_plastic'):
    try:
        h = H[nm] = hit_set(nm)
    except FileNotFoundError:
        continue
    print(f'   {nm:12s} {h["peak"]:6.1f} {h["rms25"]:6.1f} {h["centroid"]:7.0f}  | {f1(h["bands"])} | {f1(h["t20"])} | {h["t20_all"]:5.1f} | {h["flat"]:5.1f} {h["crest"]:5.1f} {h["late"]:6.1f}')
if 'hit_mid' in H:
    pk = np.array(H['hit_mid']['peaks'] + H['hit_hard']['peaks'])
    hist, edges = np.histogram(pk, bins=[1200, 2000, 3000, 3700, 4300, 4700, 5100, 5600, 6500, 7200, 9000, 11000, 14000])
    print('   ring peaks, mid+hard (bin start Hz:count):', ' '.join(f'{edges[i]:.0f}:{hist[i]}' for i in range(len(hist))), '  recorded: most in 4.3-6.5 kHz, some 3.0-3.7 and 10-13 kHz')
    print(f'   soft->hard: peak {H["hit_soft"]["peak"]:.1f} -> {H["hit_hard"]["peak"]:.1f} dB ({H["hit_hard"]["peak"] - H["hit_soft"]["peak"]:.1f} dB; impulses 0.008 and 0.1 are near the q20 and q97 of simulated hits)')

print('\n== SPIN BED ==  recorded (voice-free, hit-free windows): third-octaves flat within about 3 dB from 1.6 to 6.4 kHz, 400-1270 Hz 5-8 dB lower, recorder removes steady sound above 7 kHz;')
print('   centroid (150 Hz-16 kHz) 2272 Hz at the start of a round, 1466-1524 Hz late; level 6-12 dB lower late in the round')
try:
    x, sr = load('bed_steps')
    for i, rpm in enumerate((9000, 5000, 2500)):
        seg = x[int((i * 2 + 0.6) * sr):int((i * 2 + 1.95) * sr)]
        P, f = welch(seg, sr, 2048); P = P / (np.sum(np.hanning(2048) ** 2) * 2048 / 2)
        lv = third_levels(P, f); ref = np.mean([lv[THIRD.index(c)] for c in THIRD if 1500 < c < 6500])
        e = np.abs(bandpass(seg, sr, 1500, 6500)); e = np.convolve(e, np.ones(24) / 24, mode='same')[::12]
        print(f'   one top {rpm:5d} rpm: rms {db(rms(seg)):6.1f} dBFS  centroid {centroid(P, f, 150, 16000):5.0f} Hz  env cv {np.std(e) / np.mean(e):.2f} (recorded 0.5-0.8) | third-oct re 1.6-6.4k mean: '
              + ' '.join(f'{c:.0f}:{lv[THIRD.index(c)] - ref:+.0f}' for c in THIRD if c in (100 * 2 ** (6 / 3), 100 * 2 ** (9 / 3), 100 * 2 ** (11 / 3), 100 * 2 ** (13 / 3), 100 * 2 ** (15 / 3), 100 * 2 ** (17 / 3), 100 * 2 ** (19 / 3), 100 * 2 ** (21 / 3))))
    x, sr = load('bed_round')
    for a, b in ((0.5, 2.5), (5, 7), (9.5, 11.5)):
        seg = x[int(a * sr):int(b * sr)]; P, f = welch(seg, sr, 2048)
        print(f'   two tops, round {a:4.1f}-{b:4.1f} s of 12: rms {db(rms(seg)):6.1f} dBFS  centroid {centroid(P, f, 150, 16000):5.0f} Hz  1.5-6.5k level {db(rms(bandpass(seg, sr, 1500, 6500))):6.1f}')
except FileNotFoundError:
    pass

print('\n== LAUNCH ==  recorded (4 launches): zip 150-200 ms, level rising 15-18 dB, centroid 3.3 -> 4.7-5.2 kHz; landing knock centroid 457-642 Hz, strongest at 281-293 Hz, t20 21-31 ms, 8-10 dB over the end of the zip')
try:
    x, sr = load('launch')
    for i in range(4):
        o = 0.02 + i * 0.62; z0, z1, l = o + 0.045, o + 0.235, o + 0.3
        w = lambda a, b: x[int(a * sr):int(b * sr)]
        c = lambda s: centroid(*spectrum(s, sr), 300, 16000)
        land = w(l - 0.003, l + 0.045); P, f = spectrum(land, sr, 8192)
        print(f'   launch {i}: zip rms first/last 40 ms {db(rms(w(z0, z0 + 0.04))):6.1f}/{db(rms(w(z1 - 0.04, z1))):6.1f} dB (rise {db(rms(w(z1 - 0.04, z1))) - db(rms(w(z0, z0 + 0.04))):.1f})  centroid {c(w(z0, z0 + 0.04)):.0f} -> {c(w(z1 - 0.04, z1)):.0f} Hz'
              f' | landing: rms40 {db(rms(w(l, l + 0.04))):6.1f} ({db(rms(w(l, l + 0.04))) - db(rms(w(z1 - 0.04, z1))):+.1f} over zip end) centroid {centroid(P, f):.0f} Hz t20 {decay_time(w(l - 0.004, l + 0.2), sr) * 1000:.0f} ms peaks ' + ' '.join(f'{a:.0f}({b:.0f})' for a, b in peaks(P, f, 100, 2500, 4, 1.15)) + ' bands ' + f1(band_levels(P, f)))
    print('   recorded landing band shares: -1.6..-4.5, -2.7..-6.1, -13.8..-18.6, -15.1..-17.1, -16.2..-20.3, -24.4..-27.2')
except FileNotFoundError:
    pass

print('\n== TOPPLE / RIM RATTLE ==  recorded (one clean passage): gaps 223, 110, 30 ms then a steady 8-10 ms (about 110 clicks/s) inside 0.5 s; level rising 15 dB; ring peaks 3234 (strongest), 2742, 4102, 4570 Hz; centroid 3.3-4.2 kHz')
for nm, t0, t1 in (('topple', 0.02, 1.5), ('rattle', 0.0, 3.0)):
    try:
        x, sr = load(nm)
    except FileNotFoundError:
        continue
    seg = x[int(t0 * sr):int(t1 * sr)]
    b = bandpass(seg, sr, 1800, 7500); e = envelope(b, sr, 1.5); hop = int(sr * 0.001); ed = db(e[::hop])
    thr = np.max(ed) - 32
    pk = [i for i in range(3, len(ed) - 3) if ed[i] == max(ed[i - 3:i + 4]) and ed[i] > thr]
    iv = np.diff(pk)
    n3 = len(seg) // 3
    parts = []
    for j in range(3):
        s2 = seg[j * n3:(j + 1) * n3]; P, f = welch(s2, sr, 2048)
        sel = [v for p, v in zip(pk[:-1], iv) if j * n3 / sr * 1000 <= p < (j + 1) * n3 / sr * 1000]
        parts.append(f'[{j}] gap {np.median(sel) if sel else 0:.0f} ms, 1.8-7.5k {db(rms(bandpass(s2, sr, 1800, 7500))):.1f} dB, centroid {centroid(P, f, 500, 12000):.0f}, peaks ' + ' '.join(f'{u:.0f}' for u, v in peaks(P, f, 800, 9000, 4, 1.1)))
    dense = seg[int(len(seg) * 0.45):int(len(seg) * 0.6)]; Pd, fd = welch(dense, sr, 1024); md = (fd >= 2000) & (fd <= 7500)
    flat = 10 * np.log10(np.exp(np.mean(np.log(Pd[md] + 1e-30))) / np.mean(Pd[md]))
    print(f'   {nm}: flatness 2-7.5 kHz of the dense part {flat:.1f} dB (recorded -2.6)')
    print(f'   {nm}: first gaps ms {" ".join(str(v) for v in iv[:8])} | thirds: ' + '  '.join(parts))

print('\n== RAIL ==  not measurable in the recordings (speech harmonics mask the click rate); physics gives speed / 3.4 mm: 147 Hz at 0.5 m/s, 882 Hz at 3 m/s')
try:
    x, sr = load('rail')
    for t in (0.5, 1.5, 2.5):
        seg = x[int(t * sr):int((t + 0.1) * sr)]; r, p = mod_peak(seg, sr, 1500, 7000, 80, 1300); P, f = spectrum(seg, sr)
        print(f'   rail at {t:.1f} s (speed {0.5 + 2.5 * t / 3:.2f} m/s, tooth rate {(0.5 + 2.5 * t / 3) / 0.0034:.0f} Hz): click rate found {r:.0f} Hz (prominence {p:.0f} dB)  rms {db(rms(seg)):.1f} dB  centroid {centroid(P, f, 300, 16000):.0f} Hz')
except FileNotFoundError:
    pass

print('\n== ONE-SHOTS WITHOUT A RECORDED REFERENCE ==')
for nm in ('burst', 'pocket', 'split', 'ui_tick', 'ui_fit'):
    try:
        x, sr = load(nm)
    except FileNotFoundError:
        continue
    seg = x[:int(min(len(x), 1.5 * sr))]
    P, f = spectrum(seg[int(0.018 * sr):int(0.06 * sr)], sr, 4096)
    e = envelope(seg, sr, 2); ed = db(e[::48]); pk = [i for i in range(4, len(ed) - 4) if ed[i] == max(ed[i - 4:i + 5]) and ed[i] > np.max(ed) - 30]
    print(f'   {nm:8s} peak {db(np.max(np.abs(seg))):6.1f} dBFS  first 40 ms centroid {centroid(P, f):5.0f} Hz  bands {f1(band_levels(P, f))}  events at ms: ' + ' '.join(str(p) for p in pk[:14]) + f'  silent after {np.max(np.nonzero(np.abs(seg) > 10 ** (-60 / 20))[0]) / sr * 1000:.0f} ms')

print('\n== LEVELS ==')
try:
    x, sr = load('battle')
    bedseg = np.concatenate([x[int(a * sr):int((a + 0.2) * sr)] for a in (1.2, 1.65, 2.1, 3.0)])
    print(f'   battle mix: bed rms between hits {db(rms(bedseg)):.1f} dBFS; peak of whole mix {db(np.max(np.abs(x))):.1f} dBFS (mono fold; per-channel peak is printed by render.mjs)')
    imp = [0.017, 0.008, 0.036, 0.005, 0.1, 0.017, 0.012, 0.16, 0.025, 0.006, 0.07, 0.017]
    print('   hit over bed (peak dB / 25 ms rms dB above the bed rms): ' + '  '.join(f'{v}: {db(np.max(np.abs(x[int((1 + i * 0.45) * sr):int((1.05 + i * 0.45) * sr)]))) - db(rms(bedseg)):.0f}/{db(rms(x[int((1 + i * 0.45) * sr):int((1.025 + i * 0.45) * sr)])) - db(rms(bedseg)):.0f}' for i, v in enumerate(imp)))
    print('   recorded (through a phone limiter): 25 ms rms of soft/mid/hard hits -31/-23/-18 dBFS over a bed of about -31 (1.5-6.5 kHz) at the start of a round, so 0/8/13 dB over it')
    x, sr = load('pause')
    print(f'   pause at 1.0 s: rms 0.8-1.0 s {db(rms(x[int(.8 * sr):sr])):.1f} dB, 1.1-1.2 s {db(rms(x[int(1.1 * sr):int(1.2 * sr)])):.1f} dB, 1.2-2.0 s {db(rms(x[int(1.2 * sr):])):.1f} dB')
    x, sr = load('slow')
    print(f'   quarter speed: bed rms {db(rms(x[int(.3 * sr):int(.9 * sr)])):.1f} dB, hit 0.036 peak {db(np.max(np.abs(x[sr:int(1.3 * sr)]))):.1f} dB, centroid {centroid(*spectrum(x[sr:int(1.03 * sr)], sr)):.0f} Hz')
except FileNotFoundError:
    pass
