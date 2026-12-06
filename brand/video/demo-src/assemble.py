"""Assemble the PRE-HEDGE walkthrough: screencast frames -> 30 fps clips -> crossfaded video,
plus a numpy-synthesised lo-fi bed (ducked under the voice), voiceover, UI click / key SFX and
transition whooshes. Writes video.mp4 (silent), mix.wav, captions.srt and timeline.json in OUT."""
import json, os, subprocess, sys, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REC = os.path.join(HERE, "rec")
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)
SEGS = ["pitch", "landing", "trade", "markets_main", "connect", "position", "hedge", "overview", "simulator", "protection", "outro"]
HOLD = 0.6      # freeze the last frame of each segment this long (breathing room)
XF = 0.4        # crossfade between segments
VO_DELAY = 0.25 # voice starts just after its caption appears
FPS = 30
SR = 48000
script = {l["id"]: l for seg in json.load(open(os.path.join(HERE, "script.json"))).values() for l in seg}

# ---------------------------------------------------------------- video
metas, durs = {}, {}
for s in SEGS:
    m = json.load(open(os.path.join(REC, s, "meta.json")))
    metas[s] = m
    durs[s] = (m["T1"] - m["T0"]) + HOLD

starts, t = {}, 0.0
for s in SEGS:
    starts[s] = t
    t += durs[s] - XF
TOTAL = t + XF
print("total", round(TOTAL, 2))

def build_clip(s):
    m = metas[s]
    T0, T1 = m["T0"], m["T1"]
    fr = m["frames"]
    lst = os.path.join(OUT, f"{s}.txt")
    with open(lst, "w") as f:
        times = [max(0.0, x["ts"] - T0) for x in fr]
        for i, x in enumerate(fr):
            end = times[i + 1] if i + 1 < len(fr) else (T1 - T0)
            d = max(end - times[i], 0.001)
            if i == 0 and times[0] > 0:  # nothing before the first frame: stretch it back to 0
                d += times[0]
            f.write(f"file '{x['file']}'\nduration {d:.4f}\n")
        f.write(f"file '{fr[-1]['file']}'\n")
    clip = os.path.join(OUT, f"{s}.mp4")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst,
                    "-vf", f"fps={FPS},tpad=stop_mode=clone:stop_duration={HOLD},trim=duration={durs[s]:.4f},setpts=PTS-STARTPTS,format=yuv420p",
                    "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-r", str(FPS), clip], check=True)
    return clip

if "--audio-only" not in sys.argv:
    clips = [build_clip(s) for s in SEGS]
    args = ["ffmpeg", "-loglevel", "error", "-y"]
    for c in clips: args += ["-i", c]
    chain, prev = [], "[0:v]"
    for i in range(1, len(SEGS)):
        lab = f"[v{i}]"
        chain.append(f"{prev}[{i}:v]xfade=transition=fade:duration={XF}:offset={starts[SEGS[i]]:.4f}{lab}")
        prev = lab
    chain.append(f"{prev}fade=t=in:st=0:d=0.6,fade=t=out:st={TOTAL - 1.2:.3f}:d=1.2,format=yuv420p[vout]")
    args += ["-filter_complex", ";".join(chain), "-map", "[vout]", "-c:v", "libx264", "-preset", "slow", "-crf", "18",
             "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", str(FPS), "-movflags", "+faststart", os.path.join(OUT, "video.mp4")]
    subprocess.run(args, check=True)
    print("video ok")

# ---------------------------------------------------------------- events on the final timeline
vo_events, clicks, keys, scene_ts = [], [], [], {}
for s in SEGS:
    for e in metas[s]["log"]:
        if e["type"] == "scene": scene_ts[e["id"]] = starts[s] + e["t"]
        at = starts[s] + e["t"]
        if e["type"] == "vo": vo_events.append((at + VO_DELAY, e["id"]))
        elif e["type"] == "click": clicks.append(at)
        elif e["type"] == "key": keys.append(at)

N = int(SR * (TOTAL + 0.5))
rng = np.random.default_rng(11)
def tt(d): return np.arange(int(d * SR)) / SR
def lp(x, w):
    w = max(1, int(w)); return np.convolve(x, np.ones(w) / w, mode="same")
def hp(x): return np.concatenate([[0], np.diff(x)])
def read_wav(p):
    with wave.open(p) as w:
        assert w.getframerate() == SR, (p, w.getframerate())
        a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768
        if w.getnchannels() == 2: a = a.reshape(-1, 2).mean(1)
    return a

# voice (mono, centre)
voice = np.zeros(N)
vo_spans, srt = [], []
for at, vid in vo_events:
    a = read_wav(os.path.join(HERE, "vo", f"{vid}.wav"))
    i = int(at * SR); a = a[: N - i]
    voice[i:i + len(a)] += a
    vo_spans.append((at, at + len(a) / SR))
    srt.append((at - VO_DELAY + 0.05, at + len(a) / SR + 0.25, script[vid]["cap"]))
for (a0, a1), (b0, _) in zip(vo_spans, vo_spans[1:]):
    assert a1 <= b0 + 1e-3, f"voice overlap at {a1:.2f} > {b0:.2f}"

# ---------------------------------------------------------------- lo-fi bed, 80 BPM, swung
BPM = 80; BEAT = 60 / BPM; BAR = 4 * BEAT
L = np.zeros(N); R = np.zeros(N)
def add(sig, t0, gain=1.0, pan=0.0, dst=None):
    i = int(t0 * SR)
    if i >= N or i < 0: return
    sig = sig[: N - i] * gain
    L[i:i + len(sig)] += sig * (1 - max(0, pan)); R[i:i + len(sig)] += sig * (1 + min(0, pan))

def rhodes(f, d=2.6):
    t = tt(d)
    body = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 3) + 0.12 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t * 5))
    bell = 0.18 * np.sin(2 * np.pi * f * 7.02 * t) * np.exp(-t * 14)
    env = np.minimum(1, t / 0.008) * np.exp(-t * 1.25) * (1 - np.exp(-(d - t) * 30))
    trem = 1 + 0.12 * np.sin(2 * np.pi * 4.2 * t)
    return (body + bell) * env * trem
def pad(freqs, d):
    t = tt(d); s = sum(np.sin(2 * np.pi * f * (1 + dt) * t + p) for f in freqs for dt, p in ((-0.003, 0.0), (0.003, 1.3)))
    env = np.minimum(1, t / 1.2) * np.minimum(1, (d - t) / 1.2)
    return s * env / len(freqs)
def bass(f, d):
    t = tt(d); env = np.minimum(1, t / 0.01) * np.exp(-t * 1.6) * np.minimum(1, (d - t) / 0.05)
    return (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t)) * env
def kick():
    t = tt(0.4); f = 48 + 70 * np.exp(-t * 28); return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 8)
def snare():
    t = tt(0.25); n = lp(rng.standard_normal(len(t)), 4)
    return (n * np.exp(-t * 22) * 0.6 + np.sin(2 * np.pi * 185 * t) * np.exp(-t * 30) * 0.5)
def hat():
    t = tt(0.05); return hp(hp(rng.standard_normal(len(t)))) * np.exp(-t * 80) * 0.25

# Fmaj9 - Em7 - Dm9 - Cmaj9 (Hz)
CH = [
    ([174.61, 220.00, 261.63, 329.63, 392.00], 43.65),
    ([164.81, 196.00, 246.94, 293.66, 392.00], 41.20),
    ([146.83, 174.61, 220.00, 261.63, 329.63], 36.71),
    ([130.81, 164.81, 196.00, 246.94, 293.66], 32.70),
]
SW = 0.6  # swing ratio for 8ths
def eighth(b, k): return b + (k * BEAT if k == 0 else SW * BEAT)

drums_from = scene_ts.get("brand", starts["landing"]) - 0.1
drums_to = starts["outro"] + 0.2
bar_i, tb = 0, 0.0
while tb < TOTAL:
    notes, root = CH[bar_i % 4]
    add(pad(notes[:4], BAR + 0.6), tb, 0.05, pan=0.0)
    # comped rhodes: beat 1 and the swung "and" of 2
    for hit, g in ((tb, 0.07), (tb + eighth(BEAT, 1), 0.05)):
        for j, f in enumerate(notes):
            add(rhodes(f, 2.4), hit + 0.012 * j, g, pan=(-0.25 + 0.12 * j))
    drums = drums_from <= tb < drums_to
    if drums:
        add(bass(root * 2, BEAT * 1.8), tb, 0.28)
        add(bass(root * 3, BEAT * 0.9), tb + eighth(2 * BEAT, 1), 0.2)
        add(bass(root * 2, BEAT * 0.9), tb + 3 * BEAT, 0.22)
        for kb in (0, eighth(BEAT, 1), eighth(2 * BEAT, 1)):
            add(kick(), tb + kb, 0.55)
        for sb in (BEAT, 3 * BEAT): add(snare(), tb + sb, 0.22, pan=0.05)
        for b in range(4):
            for k in (0, 1): add(hat(), tb + eighth(b * BEAT, k), 0.4 if k == 0 else 0.25, pan=0.3)
    else:
        add(bass(root * 2, BAR * 0.95), tb, 0.12)
    # a soft pentatonic motif every 4th bar, only outside drums-off sections
    if drums and bar_i % 4 == 3:
        for k, f in enumerate([523.25, 587.33, 659.25, 783.99, 659.25]):
            add(rhodes(f, 1.2), tb + 2 * BEAT + k * BEAT * 0.5, 0.035, pan=0.35)
    bar_i += 1; tb += BAR
# final chord on the outro
add(pad(CH[0][0], 5.0), starts["outro"] + 2.0, 0.07)
for j, f in enumerate(CH[0][0]): add(rhodes(f, 4.5), starts["outro"] + 2.0 + 0.03 * j, 0.06)

# vinyl crackle + hiss
crackle = np.zeros(N)
idx = rng.integers(0, N, int(TOTAL * 9)); crackle[idx] = rng.standard_normal(len(idx)) * 0.5
crackle = hp(crackle) * 0.5 + lp(rng.standard_normal(N), 6) * 0.004
L += crackle; R += np.roll(crackle, 37)
# warm it up (gentle lowpass) and glue
L = lp(L, 3); R = lp(R, 3)
music = np.stack([L, R])
music /= np.max(np.abs(music)) + 1e-9

# ducking envelope from voice spans
duck = np.ones(N) * 0.42
for a, b in vo_spans:
    duck[int(max(0, a - 0.15) * SR): int(min(TOTAL, b + 0.1) * SR)] = 0.16
k = int(0.25 * SR); duck = np.convolve(duck, np.ones(k) / k, mode="same")
fade = np.ones(N)
fade[: int(1.0 * SR)] = np.linspace(0, 1, int(1.0 * SR))
fe = int((TOTAL - 2.0) * SR); fade[fe:] = np.linspace(1, 0, N - fe)
music *= duck * fade

# ---------------------------------------------------------------- SFX
sfx = np.zeros((2, N))
def put(sig, at, gain, pan=0.0):
    i = int(at * SR)
    if i >= N or i < 0: return
    s = sig[: N - i] * gain
    sfx[0, i:i + len(s)] += s * (1 - max(0, pan)); sfx[1, i:i + len(s)] += s * (1 + min(0, pan))
def click_sfx():
    t = tt(0.05)
    return np.sin(2 * np.pi * 1650 * t) * np.exp(-t * 120) * 0.7 + hp(rng.standard_normal(len(t))) * np.exp(-t * 260) * 0.35
def key_sfx():
    t = tt(0.035); f = rng.uniform(2600, 3400)
    return hp(rng.standard_normal(len(t))) * np.exp(-t * 300) * 0.5 + np.sin(2 * np.pi * f * t) * np.exp(-t * 250) * 0.2
def whoosh(d=0.6):
    t = tt(d); n = rng.standard_normal(len(t))
    out = np.zeros(len(t)); seg = int(0.02 * SR)
    for a in range(0, len(t), seg):
        w = int(30 - 24 * np.sin(np.pi * a / len(t)))
        out[a:a + seg] = lp(n[a:a + seg + w], w)[: len(out[a:a + seg])]
    return out * np.sin(np.pi * t / d) ** 2
for c in clicks: put(click_sfx(), c, 0.32)
for kk in keys: put(key_sfx(), kk, 0.22, pan=rng.uniform(-0.2, 0.2))
for s in SEGS[1:]:
    put(whoosh(0.6), starts[s] - 0.1, 0.10, pan=0.0)
for k, t in scene_ts.items():
    if k != "wick": put(whoosh(0.5), t - 0.15, 0.08, pan=0.0)

mix = music + sfx + np.stack([voice, voice]) * 0.95
peak = np.max(np.abs(mix))
mix = mix / max(peak, 1e-9) * 0.9
pcm = (np.clip(mix, -1, 1).T * 32767).astype(np.int16)
with wave.open(os.path.join(OUT, "mix.wav"), "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

def ts(x):
    h = int(x // 3600); m = int(x % 3600 // 60); s = x % 60
    return f"{h:02d}:{m:02d}:{int(s):02d},{int(round((s - int(s)) * 1000)) % 1000:03d}"
with open(os.path.join(OUT, "captions.srt"), "w") as f:
    for i, (a, b, c) in enumerate(srt, 1):
        nxt = srt[i][0] - 0.02 if i < len(srt) else b
        f.write(f"{i}\n{ts(a)} --> {ts(min(b, nxt))}\n{c}\n\n")
json.dump({"total": TOTAL, "starts": starts, "vo": vo_events}, open(os.path.join(OUT, "timeline.json"), "w"), indent=1)
print("audio ok", pcm.shape, "clicks", len(clicks), "keys", len(keys))
