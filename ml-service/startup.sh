#!/bin/bash
# startup.sh — SCI ML Service launcher
# AI/agent API keys are NOT required; the ML service is optional (engine falls back to rules).
# Runs in the project's .venv if present; no system-wide pip / --break-system-packages.
set -e

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
cd "$HERE"

ML_PYTHON="python3"
if [ -x "$ROOT/.venv/bin/python3" ]; then
    ML_PYTHON="$ROOT/.venv/bin/python3"
fi

echo "[SCI-ML] Installing dependencies..."
"$ML_PYTHON" -m pip install -r requirements.txt -q 2>/dev/null || echo "[SCI-ML] (ML deps may already be installed; ML optional)"

PORT="${ML_PORT:-3002}"
echo "[SCI-ML] Launching Flask ML service on port $PORT..."
ML_PORT="$PORT" "$ML_PYTHON" app.py &
echo "[SCI-ML] ML service started (PID $!)"
wait
