#!/usr/bin/env bash
set -euo pipefail
node render.cjs frames
node render.cjs | ffmpeg -y -hide_banner -loglevel error -f rawvideo -pixel_format rgba -video_size 1920x1080 -framerate 24 -i pipe:0 -vf "scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p" -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:v libx264 -preset veryfast -crf 15 -threads 4 -movflags +faststart -metadata title="code-align | The missing guide" silent.mp4
