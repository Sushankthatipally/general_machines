import { expect, test } from "@playwright/test";
import { encodeInput } from "../../src/lib/share";
import { preset } from "./helpers";

const code = () => encodeInput(preset("wide-road").input);

test("/api/health is ok", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test("/api/ar returns a GLB for a valid code, for each design and scale", async ({ request }) => {
  for (const design of ["tower-podium", "slab", "envelope-reference"]) {
    for (const scale of ["real", "tabletop"]) {
      const res = await request.get(`/api/ar?p=${code()}&design=${design}&scale=${scale}&env=1`);
      expect(res.status(), `${design} ${scale}`).toBe(200);
      expect(res.headers()["content-type"]).toContain("model/gltf-binary");
      const body = await res.body();
      expect(body.subarray(0, 4).toString("ascii")).toBe("glTF");
      expect(body.length).toBeGreaterThan(1000);
    }
  }
});

test("/api/ar returns 400 for junk", async ({ request }) => {
  const cases = [
    "/api/ar",
    "/api/ar?p=junk&design=slab",
    "/api/ar?p=&design=slab",
    `/api/ar?p=${code()}`,
    `/api/ar?p=${code()}&design=nope`,
    `/api/ar?p=${code()}&design=slab&scale=huge`,
    `/api/ar?p=${code()}&design=slab&env=2`,
    `/api/ar?p=${"A".repeat(9000)}&design=slab`,
    "/api/ar?p=%00%ff&design=slab",
  ];
  for (const url of cases) {
    const res = await request.get(url);
    // The live proxy answers 414 for a very long URL before the app sees it.
    const long = url.length > 4000;
    if (long) {
      expect([400, 414]).toContain(res.status());
      continue;
    }
    expect(res.status(), url.slice(0, 60)).toBe(400);
    expect(await res.json()).toHaveProperty("error");
  }
});

test("/api/ar on a plot with no buildable area does not crash", async ({ request }) => {
  const res = await request.get(`/api/ar?p=${encodeInput(preset("tiny").input)}&design=slab`);
  expect([200, 400, 404]).toContain(res.status());
});
