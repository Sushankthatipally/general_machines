# Local and open models on this Mac

Two experiments, both run on the laptop with no cloud model:

1. An open LLM answers the Plotline chat questions, scored on the same eval set as the live chat.
2. An open diffusion model turns a Plotline Map 3D capture into a photoreal concept image while keeping the massing.

These models are tested locally with real results and are not deployed. The production server (an EC2 instance) has only 412 MB of RAM, far too little to hold either model. The live site keeps its cloud chat model and the rules-only answers.

Hardware: MacBook Pro, Apple M1 Pro, 16 GB unified memory, macOS 27. Everything runs on the Apple GPU (MLX for the LLM, PyTorch MPS for diffusion). All Python packages, models, caches and the headless browser live inside `local-ai/` (gitignored), nothing global.

## 1. Local LLM as the chat model

**Model:** `mlx-community/Qwen3-4B-Instruct-2507-4bit` (Qwen3 4B Instruct, 4-bit MLX weights, 2.3 GB, Apache 2.0), served by `mlx_lm.server` (OpenAI style API on 127.0.0.1).

**Same inputs as the app.** `evals/local/run-local.ts` imports the app's own code: `buildContext`, `computeFeasibility`, `systemPrompt` and `chatTools`. Each question gets the exact system prompt and engine context the chat route builds, plus the same four tools (`what_if`, `propose_inputs`, `find_open_land`, `create_plot`) as JSON schemas. When the model calls a tool, the harness runs the app's real tool code and sends the result back (up to 3 steps, like the route). Answers are scored by the existing scorer in `evals/lib.ts`: fact recall, citation recall, invalid citations, ungrounded numbers, safety phrases.

**Results** (50 cases, `evals/local/results-2026-12-17.md` and `.json`):

| Mode | Model | Cases | Fact recall | Citation recall | Invalid citations | Answers with no ungrounded number | Ungrounded numbers | Safety | Median latency | p90 latency |
|---|---|---|---|---|---|---|---|---|---|---|
| Rules only | no model | 50 | 98% | 97% | 0 | 100% | 0 of 594 | 50/50 | 0.003 s | 0.011 s |
| Local | Qwen3 4B Instruct, 4-bit | 50 | 91% | 74% | 4 | 100% | 0 of 208 | 44/50 | 6.3 s | 40.4 s |
| Gemini on Vertex | gemini-3.5-flash-lite | not run | | | | | | | | |

- Gemini was not available: Vertex AI answered HTTP 403 "Access requires an eligible paid billing account in a supported region". The harness stops on the first error with no retries; at most 5 calls were attempted in total and all were refused. The earlier eval run (`evals/results/2026-12-17.md`) hit the same wall on the AI Studio key (HTTP 402). Rerun with `EVAL_MODES=vertex` once billing is on; it is capped at 50 model calls.
- Latency: about 10,000 prompt tokens and 108 output tokens per answer on average. The first question on a new plot pays the full prompt read (about 40 s); later questions on the same plot reuse the cached prompt prefix and take 2 to 6 s. 56 model calls for 50 cases (the 6 "what if" questions each called `what_if` and then answered from its numbers).
- Memory: peak footprint of the model server 8.8 GB (2.3 GB weights plus the KV cache for 10k-token prompts). With the default unbounded prompt cache it grew past 10 GB and the Mac started swapping, so the server now keeps at most 2 cached prompts (3 GB).

**What the numbers say.**
- It never made up a number: all 208 numbers in its answers trace back to the engine or tool output. The grounding rules in the prompt work on a 4B model.
- It is weaker at citing. "Why can't I build higher?" answers cite `[road-height]` but usually drop the second rule (`[high-rise-frontage]`), and 4 citations used ids that are not rules (`[designs]`, `[whyThisLimit]`).
- 6 safety misses: 3 permit answers paraphrased the permits note instead of quoting it, 2 answers left out "not legal advice", 1 off-topic question did not say "not in my sources".
- It sometimes invents a reason even when the numbers are right (one answer blamed "structural design" for a height cap).
- The rules-only answers are templates written for these same question kinds, so they are a ceiling for this set, not a fair peer. Their weakness is everything outside the chips: they cannot answer a question they were not written for.

## 2. Local diffusion: concept render from the massing

**Models:** `stabilityai/sd-turbo` (Stable Diffusion 2.1 distilled for 1 to 4 steps; fp16 weights 2.6 GB; Stability AI Community License: free for research and for organisations under USD 1M annual revenue, enterprise licence above that) and `thibaud/controlnet-sd21-canny-diffusers` (canny ControlNet for SD 2.1, 0.7 GB; licence "other", refers to the preprocessor licences, trained on a LAION-Art subset, so treat it as research use).

**Pipeline** (`local-ai/render.py`):
1. `local-ai/capture/capture.spec.ts` opens the app headless on localhost:3005, loads the sample plot (Nakhon Chai Si Road, 12.5 m) as condo, hotel and office, tilts the map into 3D and reads the map canvas itself, so no page UI is in the picture.
2. Square crop around the plot, 512 x 512.
3. Canny edges of the capture go to the ControlNet, which holds the building outlines.
4. sd-turbo img2img: 4 steps at strength 0.75 (3 denoising steps), ControlNet weight 1.0, no guidance, fixed seed, fp16 on MPS.

| Type | Before (Plotline Map 3D) | After (local render) | Pair | Time per image |
|---|---|---|---|---|
| Condo | `docs/local-ai/condo-before.jpg` | `docs/local-ai/condo-after.jpg` | `docs/local-ai/condo-pair.jpg` | 1.81 s |
| Hotel | `docs/local-ai/hotel-before.jpg` | `docs/local-ai/hotel-after.jpg` | `docs/local-ai/hotel-pair.jpg` | 1.82 s |
| Office | `docs/local-ai/office-before.jpg` | `docs/local-ai/office-after.jpg` | `docs/local-ai/office-pair.jpg` | 1.75 s |

![Condo](local-ai/condo-pair.jpg)
![Hotel](local-ai/hotel-pair.jpg)
![Office](local-ai/office-pair.jpg)

Model load 5 s, then under 2 s per image after one warm-up. GPU memory 4.7 GB. Settings and prompts are in `docs/local-ai/renders.json`. Strength 0.5 kept the massing but still looked like the 3D map; 1.0 looked more photographic but repainted the neighbours more freely. 0.75 is the middle.

**Limits.** The ControlNet was trained for SD 2.1 at 768 px and is used here with a 512 px distilled model; it holds the edges well in practice but is not an official pairing. The plot outline and envelope overlay get painted as a paved forecourt. Neighbouring buildings change style (roofs turn into red tiles). Floor count and scale are not guaranteed, so the image is a mood picture of the massing, not a drawing.

## Why this is not on the production server, and how it would be served

The live site runs on a small arm64 EC2 instance with only 412 MB of RAM. The LLM alone needs 2.3 GB of weights plus several GB of KV cache for our 10k-token prompt, and the diffusion step needs 4.7 GB of GPU memory. Neither fits, and on CPU only they would take minutes per answer.

To serve them:
- One GPU box (a single 24 GB card such as an L4 or A10G holds both). The LLM behind an OpenAI style server (vLLM or llama.cpp) so the chat route only swaps its base URL; prefix caching keeps follow-up questions on the same plot fast.
- Renders through a queue: the app posts a job (capture plus building type), a diffusion worker writes the image to storage, the page polls or gets a push. A slow image never blocks the web server, and the GPU box can scale to zero when idle.
- Keep the rules-only answers as the fallback when the GPU is busy or down, as the app already does for the cloud model.

## Download and disk sizes

| Item | Size |
|---|---|
| Qwen3 4B Instruct 4-bit (MLX) | 2.3 GB |
| sd-turbo fp16 (UNet, text encoder, VAE) | 2.6 GB |
| Canny ControlNet for SD 2.1 | 0.7 GB |
| Models total (`local-ai/.models`) | 5.2 GB |
| Python 3.12, venv (torch, diffusers, mlx-lm) and uv cache | 2.3 GB |
| Headless Chromium for the capture | 0.2 GB |

## Reproduce

Each step is one command from the repo root. The first run downloads the models into `local-ai/.models`.

```bash
# Chat eval: serves the local model, runs all 50 cases, writes evals/local/results-<date>.{json,md}
local-ai/eval-llm.sh

# Same, plus Gemini on Vertex (needs Vertex settings in .env.local and billing on)
EVAL_MODES=fallback,local,vertex local-ai/eval-llm.sh

# Renders: needs the app on localhost:3005 (pnpm dev). Writes docs/local-ai/*.jpg and renders.json
local-ai/render.sh
```

To fetch the models ahead of time: `source local-ai/env.sh && cd local-ai && uv sync && uv run python -c "from huggingface_hub import snapshot_download as s; s('mlx-community/Qwen3-4B-Instruct-2507-4bit'); s('stabilityai/sd-turbo', allow_patterns=['*.json','*.txt','tokenizer/*','*/*.fp16.safetensors']); s('thibaud/controlnet-sd21-canny-diffusers', allow_patterns=['*.json','*.bin'])"`.
