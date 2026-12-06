"""Voiceover with Kokoro TTS (Apache 2.0): script.json "say" lines -> vo/<id>.wav (48 kHz mono,
trimmed, gently EQ'd/compressed, loudness-matched) + vo/durations.json.
Usage: tts.py <demo dir> [voice] [speed] [only_ids,comma]"""
import json, os, subprocess, sys
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

D = sys.argv[1]
K = os.path.dirname(os.path.abspath(__file__))
VOICE = sys.argv[2] if len(sys.argv) > 2 else "af_heart"
SPEED = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
ONLY = set(sys.argv[4].split(",")) if len(sys.argv) > 4 else None
k = Kokoro(f"{K}/tts-voices/kokoro/kokoro-v1.0.onnx", f"{K}/tts-voices/kokoro/voices-v1.0.bin")
lines = [l for seg in json.load(open(f"{D}/script.json")).values() for l in seg]
os.makedirs(f"{D}/vo", exist_ok=True)
dur_path = f"{D}/vo/durations.json"
durs = json.load(open(dur_path)) if (ONLY and os.path.exists(dur_path)) else {}
for l in lines:
    if ONLY and l["id"] not in ONLY: continue
    samples, sr = k.create(l["say"], voice=VOICE, speed=SPEED, lang="en-us")
    raw = f"{D}/vo/{l['id']}.raw.wav"; out = f"{D}/vo/{l['id']}.wav"
    sf.write(raw, np.asarray(samples, dtype=np.float32), sr)
    # trim edge silence, warm EQ, light compression, loudness-match every clip, 48 kHz
    af = ("silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.03,areverse,"
          "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.08,areverse,"
          "highpass=f=70,equalizer=f=180:t=q:w=1:g=1.5,equalizer=f=3500:t=q:w=1.2:g=1.5,"
          "acompressor=threshold=-20dB:ratio=2.5:attack=8:release=120:makeup=2,"
          "loudnorm=I=-16:TP=-2:LRA=7,aresample=48000")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", raw, "-af", af, "-ac", "1", "-ar", "48000", out], check=True)
    info = sf.info(out); durs[l["id"]] = round(info.frames / info.samplerate, 3)
    print(l["id"], durs[l["id"]])
json.dump(durs, open(dur_path, "w"), indent=1)
print("total", round(sum(durs.values()), 1))
