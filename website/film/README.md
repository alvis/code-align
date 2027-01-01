# The missing guide

[Watch the narrated cut](../static/demo.mp4) or read [the scene notes](Demo.md). The captures and spoken lines document the original preview. The [site fixtures](../scripts/fixtures.mjs) track the newer CLI separately.

## Render the visuals

Work in a disposable copy of this directory with Node 24 and FFmpeg. The renderer draws 2,160 frames. To reuse the finished soundtrack, keep the original site checkout as the audio source.

```sh
# Start in website/film
original="$PWD/../static/demo.mp4"
temp=$(mktemp -d)
cp -R . "$temp/"
cd "$temp"
npm install --no-save @napi-rs/canvas@1.2.1
node render.cjs frames
bash render.sh
ffmpeg -i silent.mp4 -i "$original" -map 0:v -map 1:a -c copy -shortest preview.mp4
```

The render uses bundled fonts with licenses in `art/`. The SRT file follows the final edit. The archived `capture.py` script can refresh the command recordings in a disposable copy with `CODE_ALIGN_BIN` set to the absolute path of a built CLI. Timing and JSON fields can differ between versions.

## Production notes

The Python scripts record the original production process. `foley.py` produces the effects track. `arrange.py` uses NumPy, SciPy, FFmpeg and separate studio recordings (`read-1.wav`, `delta.wav`, `score.wav` and `effects.wav`). The raw takes and separate score stay outside Git. The released mix is embedded in the film.

`narrate.py` is an optional recording tool for a separate unvoiced `demo.mp4`. Running it sends the script to ElevenLabs and can incur charges. It requires an environment variable named `ELEVENLABS_API_KEY`. Neither site builds nor film playback runs this tool.
