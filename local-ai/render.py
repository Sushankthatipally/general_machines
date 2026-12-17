"""Turns a Plotline Map 3D capture into a photoreal concept image on this Mac, keeping the massing.

sd-turbo (img2img, few steps) guided by a canny ControlNet, on Apple MPS in fp16.
Reads local-ai/inputs/<type>.png (made by capture/capture.spec.ts), writes small JPEGs and timings
to docs/local-ai/. Run: uv run python render.py
"""

import json
import os
import platform
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.environ.setdefault("HF_HOME", str(HERE / ".models"))
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

import cv2  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
from diffusers import ControlNetModel, StableDiffusionControlNetImg2ImgPipeline  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

BASE = "stabilityai/sd-turbo"
CONTROLNET = "thibaud/controlnet-sd21-canny-diffusers"
OUT = Path(os.environ.get("RENDER_OUT", HERE.parent / "docs" / "local-ai"))
SIZE = 512
STEPS = 4
STRENGTH = float(os.environ.get("RENDER_STRENGTH", 0.75))  # 3 of 4 steps run: repaints the surfaces, the ControlNet holds the edges
CONTROL_SCALE = float(os.environ.get("RENDER_CONTROL", 1.0))
SEED = 7

PROMPTS = {
    "condo": "photo of a modern residential condominium tower in Bangkok, white concrete and glass balconies, street level shops, surrounded by low rise shophouses, daylight, aerial photo, realistic",
    "hotel": "photo of a small modern boutique hotel building in Bangkok, warm facade, vertical fins, glass lobby at street level, among low rise shophouses, daylight, aerial photo, realistic",
    "office": "photo of a modern office building in Bangkok, glass curtain wall, aluminium fins, among low rise shophouses, daylight, aerial photo, realistic",
}
NEGATIVE = "cartoon, drawing, blurry, distorted, text, watermark"


def square(img: Image.Image) -> Image.Image:
    """Square crop around the middle of the capture, where the plot sits."""
    w, h = img.size
    s = min(w, h)
    left, top = (w - s) // 2, max(0, int(h * 0.48) - s // 2)
    return img.crop((left, top, left + s, top + s)).resize((SIZE, SIZE), Image.LANCZOS)


def canny(img: Image.Image) -> Image.Image:
    edges = cv2.Canny(np.array(img.convert("L")), 80, 180)
    return Image.fromarray(np.stack([edges] * 3, axis=-1))


def pair(before: Image.Image, after: Image.Image) -> Image.Image:
    out = Image.new("RGB", (SIZE * 2 + 8, SIZE + 28), "white")
    out.paste(before, (0, 28))
    out.paste(after, (SIZE + 8, 28))
    d = ImageDraw.Draw(out)
    d.text((8, 8), "Plotline Map 3D capture", fill="black")
    d.text((SIZE + 16, 8), f"Local render: sd-turbo + canny ControlNet, {STRENGTH} strength", fill="black")
    return out


def main() -> None:
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    dtype = torch.float16 if device == "mps" else torch.float32
    t0 = time.perf_counter()
    controlnet = ControlNetModel.from_pretrained(CONTROLNET, torch_dtype=dtype)
    pipe = StableDiffusionControlNetImg2ImgPipeline.from_pretrained(BASE, controlnet=controlnet, torch_dtype=dtype, variant="fp16", safety_checker=None)
    pipe.to(device)
    pipe.set_progress_bar_config(disable=True)
    load_s = time.perf_counter() - t0

    OUT.mkdir(parents=True, exist_ok=True)
    runs = []
    # One untimed warm-up, so the first timed image does not carry the MPS kernel compile.
    warm = square(Image.open(HERE / "inputs" / "condo.png").convert("RGB"))
    pipe(prompt="building", image=warm, control_image=canny(warm), num_inference_steps=STEPS, strength=STRENGTH, guidance_scale=0.0)
    for kind, prompt in PROMPTS.items():
        before = square(Image.open(HERE / "inputs" / f"{kind}.png").convert("RGB"))
        g = torch.Generator("cpu").manual_seed(SEED)
        t = time.perf_counter()
        after = pipe(
            prompt=prompt,
            negative_prompt=NEGATIVE,
            image=before,
            control_image=canny(before),
            num_inference_steps=STEPS,
            strength=STRENGTH,
            guidance_scale=0.0,
            controlnet_conditioning_scale=CONTROL_SCALE,
            generator=g,
        ).images[0]
        if device == "mps":
            torch.mps.synchronize()
        secs = time.perf_counter() - t
        before.save(OUT / f"{kind}-before.jpg", quality=85)
        after.save(OUT / f"{kind}-after.jpg", quality=85)
        pair(before, after).save(OUT / f"{kind}-pair.jpg", quality=85)
        runs.append({"type": kind, "seconds": round(secs, 2), "prompt": prompt})
        print(f"{kind}: {secs:.2f} s")

    report = {
        "base": BASE,
        "controlnet": CONTROLNET,
        "device": device,
        "dtype": str(dtype).replace("torch.", ""),
        "machine": f"{platform.machine()} {platform.mac_ver()[0]}",
        "size": SIZE,
        "steps": STEPS,
        "strength": STRENGTH,
        "controlnetScale": CONTROL_SCALE,
        "seed": SEED,
        "loadSeconds": round(load_s, 1),
        "mpsMemoryMB": round(torch.mps.driver_allocated_memory() / 2**20) if device == "mps" else None,
        "runs": runs,
    }
    (OUT / "renders.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
