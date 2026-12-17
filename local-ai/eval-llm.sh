#!/usr/bin/env bash
# Local LLM eval: serves the open model with mlx-lm, runs the chat eval set through the app's own
# prompt, context and tools, and writes evals/local/results-<date>.{json,md}.
# Usage: local-ai/eval-llm.sh   (EVAL_MODES=fallback,local,vertex to add Gemini on Vertex)
set -euo pipefail
source "$(dirname "$0")/env.sh"
MODEL="${LOCAL_MODEL:-mlx-community/Qwen3-4B-Instruct-2507-4bit}"
PORT="${LOCAL_PORT:-8090}"
cd "$HERE" && uv sync -q
"$HERE/.venv/bin/mlx_lm.server" --model "$MODEL" --host 127.0.0.1 --port "$PORT" \
  --prompt-cache-size 2 --prompt-cache-bytes 3000000000 > "$HERE/.server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
until curl -sf "http://127.0.0.1:$PORT/v1/models" > /dev/null; do sleep 2; done
cd "$HERE/.." && LOCAL_URL="http://127.0.0.1:$PORT/v1" LOCAL_PID=$SERVER EVAL_MODES="${EVAL_MODES:-fallback,local}" \
  pnpm exec vitest run --config evals/local/vitest.config.ts
