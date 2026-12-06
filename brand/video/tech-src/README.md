# Technical video sources

How `brand/video/prehedge-technical.mp4` (3:27, 1080p30, −14 LUFS) was made. Nothing in here is used by the app.

1. **Slides:** `gen_deck.py <repo>` builds `deck.html` from `deck.css` and `deck.js`.
   - Every code panel quotes the repository verbatim, with real line numbers.
   - The test list is real `vitest --reporter=verbose` output (`tests.txt`).
   - The transaction card uses the verified devnet buy from the demo video.
   - Fonts: copy Geist and Geist Mono (`node_modules/geist`, OFL) into `fonts/`.
2. **Voiceover:** `tts.py` speaks `script.json` with Kokoro TTS (Apache 2.0), voice `af_heart`.
3. **Capture:** `record.cjs` steps the deck in sync with each voiceover line and records it with a CDP screencast. `measure.cjs` checks that no slide runs into the caption area.
4. **Assembly:** `assemble.py` produces the 30 fps video, an original lo-fi bed ducked under the voice, the transition whooshes and the `.srt` captions. A final ffmpeg pass applies loudnorm and muxes the result.
