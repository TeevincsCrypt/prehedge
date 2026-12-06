# Demo walkthrough sources

How `brand/video/prehedge-demo.mp4` (4:27, 1080p30, −14 LUFS) was made. It opens with a ~1-minute pitch (`gen_pitch.py` → `cards/pitch.html`, recorded by `record-pitch.cjs`), then the product walkthrough. Nothing in here is used by the app.

1. **Voiceover:** `tts.py` speaks each line of `script.json` ("say") with [Kokoro TTS](https://github.com/thewh1teagle/kokoro-onnx) (Apache 2.0), voice `af_heart`. Each clip is trimmed, EQ'd, lightly compressed and loudness-matched to 48 kHz mono in `vo/<id>.wav`, with lengths in `vo/durations.json`.
2. **Capture:** `record.cjs` drives Playwright against two local builds: mainnet on :3100 and testnet (`NEXT_PUBLIC_CLUSTER=devnet`) on :3101.
   - Frames come from a CDP screencast.
   - Captions and the cursor are drawn by an in-page overlay.
   - `rec.css` turns off backdrop blur so capture runs at ~40 fps.
   - The devnet demo wallet key is read from a local `demo-wallet.json`, which is not committed. The hedge purchase in the video is a real devnet transaction signed by that wallet.
   - `activity.json` (optional, not committed) seeds the app's activity log with the verified buys, so the cost basis shows on later pages.
3. **Assembly:** `assemble.py` builds the video and the audio.
   - **Video:** frames are retimed to 30 fps clips, then joined with 0.4 s crossfades.
   - **Audio:** an original lo-fi bed synthesised with numpy, ducked under the voice, plus click, key and whoosh SFX at the logged times. It also writes the captions as `.srt`.
   - **Finish:** a final ffmpeg pass (loudnorm, AAC) muxes the result.
