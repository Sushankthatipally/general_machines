#!/usr/bin/env bash
# Local diffusion: captures the sample plot in Map 3D for condo, hotel and office from the app on
# localhost:3005 (start it with pnpm dev), then renders each with sd-turbo + canny ControlNet on MPS.
# Writes docs/local-ai/<type>-{before,after,pair}.jpg and renders.json.
# Usage: local-ai/render.sh
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$HERE" && uv sync -q
cd "$HERE/.." && pnpm exec playwright install chromium-headless-shell > /dev/null
pnpm exec playwright test --config local-ai/capture/playwright.config.ts --workers 1
cd "$HERE" && uv run --no-sync python render.py
