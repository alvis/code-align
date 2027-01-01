#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export LEAN_PATH=.
lean --version
lean -o Method.olean -c Method.c Method.lean
lean -o Main.olean -c Main.c Main.lean
lean -o Guide.olean Guide.lean
lean Evidence.lean
leanc -o compare Main.c Method.c
python3 verify.py
./compare < conflict.jsonl
