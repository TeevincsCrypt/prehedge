# Demo walkthrough sources

How `brand/video/prehedge-demo.mp4` (3:36, 1080p30, −14 LUFS) was made. Nothing in here is used by the app.

1. **Voiceover:** each line in `script.json` ("say") is spoken by [Piper TTS](https://github.com/rhasspy/piper) with the LibriTTS high voice, speaker 45 (CC BY 4.0, openslr.org/60). The WAVs (48 kHz mono) are trimmed and compressed into `vo/<id>.wav`, with `vo/durations.json` listing their lengths.
2. **Capture:** `record.cjs` drives Playwright against two local builds: mainnet on :3100 and testnet (`NEXT_PUBLIC_CLUSTER=devnet`) on :3101.
   - Frames come from a CDP screencast.
   - Captions and the cursor are drawn by an in-page overlay.
   - `rec.css` turns off backdrop blur so capture runs at ~40 fps.
   - The devnet demo wallet key is read from a local `demo-wallet.json`, which is not committed.
3. **Assembly:** `assemble.py` builds the video and the audio.
   - **Video:** frames are retimed to 30 fps clips, then joined with 0.4 s crossfades.
   - **Audio:** an original lo-fi bed synthesised with numpy, ducked under the voice, plus click, key and whoosh SFX at the logged times. It also writes the captions as `.srt`.
   - **Finish:** a final ffmpeg pass (loudnorm, AAC) muxes the result.
