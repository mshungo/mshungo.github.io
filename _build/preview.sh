#!/bin/sh
# Build and serve the site locally: http://localhost:${PORT:-8000}/
set -e
cd "$(dirname "$0")/.."
python3 _build/build.py
echo "Preview: http://localhost:${PORT:-8000}/  (fr)  /en/  (en)  — Ctrl+C to stop"
exec python3 -m http.server "${PORT:-8000}" --bind 127.0.0.1
