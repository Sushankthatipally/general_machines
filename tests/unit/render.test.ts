import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APICallError, NoImageGeneratedError } from "ai";
import { computeFeasibility } from "@/lib/engine";
import { renderFacts } from "@/lib/render/facts";
import { buildRenderPrompt, massingParts } from "@/lib/render/prompt";
import { MAX_BODY_BYTES, MAX_IMAGE_BYTES, MAX_MASK_BYTES, nearestAspectRatio, parseMask, parseSnapshot, renderErrorCode } from "@/lib/render/request";
import { encodeInput } from "@/lib/share";
import type { Design, PlotInput } from "@/lib/types";
import { input, road, SQ40 } from "./helpers";

// The route must never reach the network in tests: the image call is replaced here.
const generateImage = vi.hoisted(() => vi.fn());
vi.mock("ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("ai")>()), generateImage }));

const plot = input(SQ40, [{ ...road(0, 30), roadName: "Sukhumvit Soi 31" }]);
const result = computeFeasibility(plot);
if (!result.ok) throw new Error("fixture plot should compute");
const designs = [...result.designs, result.reference];

function png(width: number, height: number, padTo = 32): Uint8Array {
  const b = new Uint8Array(Math.max(padTo, 33));
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const v = new DataView(b.buffer);
  v.setUint32(16, width);
  v.setUint32(20, height);
  return b;
}

function jpeg(width: number, height: number): Uint8Array {
  // SOI, an APP0 segment to skip, then SOF0 with the size.
  const app0 = [0xff, 0xe0, 0, 16, ...new Array(14).fill(0)];
  const sof0 = [0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3, ...new Array(9).fill(0)];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof0, 0xff, 0xd9]);
}

const dataUrl = (type: string, bytes: Uint8Array) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;

describe("render prompt", () => {
  it("states the floor count, height and footprint of the design it was given", () => {
    for (const d of designs) {
      const text = buildRenderPrompt({ design: d, input: plot, source: "map" });
      expect(text).toContain(`${d.floors.length} floors in total`);
      expect(text).toContain(`about ${Math.round(d.heightM)} m tall`);
      expect(text).toContain(Math.round(d.footprintSqm).toLocaleString("en-US"));
    }
  });

  it("asks to keep the massing and setbacks, Bangkok context, daylight, no text, and says it is a concept", () => {
    const text = buildRenderPrompt({ design: designs[0], input: plot, source: "map" });
    expect(text).toMatch(/setbacks/);
    expect(text).toMatch(/Do not add, remove, stretch or move/);
    expect(text).toMatch(/Bangkok/);
    expect(text).toMatch(/daylight/);
    expect(text).toMatch(/Do not include any text, letters, numbers, logos/);
    expect(text).toMatch(/concept render/);
    expect(text).toContain("Sukhumvit Soi 31 (about 30 m wide");
  });

  it("uses condo balconies for a condo and a curtain wall for an office", () => {
    expect(buildRenderPrompt({ design: designs[0], input: plot, source: "map" })).toMatch(/balcony on every residential floor/);
    const office = { ...plot, buildingType: "office" as const };
    expect(buildRenderPrompt({ design: designs[0], input: office, source: "map" })).toMatch(/curtain wall/);
  });

  it("keeps the snapshot camera for the map view and replaces the map with a streetscape", () => {
    const text = buildRenderPrompt({ design: designs[0], input: plot, source: "map" });
    expect(text).toMatch(/Keep the camera exactly as in the snapshot/);
    expect(text).toMatch(/replace the map with a real Bangkok streetscape/);
  });

  it("for Street View, replaces only the outlined model and keeps the real photo around it", () => {
    const d = designs[0];
    const text = buildRenderPrompt({ design: d, input: plot, source: "street", hasMask: true });
    expect(text).toMatch(/real Google Street View photo/);
    expect(text).toContain("Replace the simple massing model inside the outlined area with a photorealistic contemporary Bangkok condominium");
    expect(text).toContain(`exactly ${d.floors.length} floors, about ${Math.round(d.heightM)} m tall`);
    expect(text).toMatch(/Keep everything outside the outline unchanged: the real street, the neighbouring buildings, .*the sky, cars/);
    expect(text).toMatch(/Image 2 is a mask of the same size: white where the proposed building is/);
    expect(text).toMatch(/Remove the magenta outline/);
    expect(text).toMatch(/Do not include any text, letters, numbers, logos/);
    expect(text).toMatch(/concept render/);
    expect(text).not.toMatch(/teal|replace the map/);
  });

  it("only mentions a mask when one is sent", () => {
    expect(buildRenderPrompt({ design: designs[0], input: plot, source: "street" })).not.toMatch(/Image 2/);
  });

  it("for Real city 3D, keeps the real city and camera and replaces the plain model", () => {
    const d = designs[0];
    const text = buildRenderPrompt({ design: d, input: plot, source: "city" });
    expect(text).toMatch(/photorealistic 3D city model of Bangkok/);
    expect(text).toMatch(/Replace that simple model with a photorealistic contemporary Bangkok condominium/);
    expect(text).toContain(`exactly ${d.floors.length} floors`);
    expect(text).toMatch(/every real building, road, tree and the skyline stay at the same place, size and height/);
    expect(text).toMatch(/Keep the camera exactly as in the image/);
    expect(text).toMatch(/Do not include any text/);
  });

  it("uses the type's materials for every source", () => {
    const office = { ...plot, buildingType: "office" as const };
    for (const source of ["street", "city", "map"] as const) {
      expect(buildRenderPrompt({ design: designs[0], input: office, source })).toMatch(/curtain wall/);
    }
  });

  it("groups floors into a podium and a tower", () => {
    const floor = (index: number, areaSqm: number) => ({ index, baseM: index * 3, topM: index * 3 + 3, polygons: [], areaSqm });
    const d = { ...designs[0], floors: [floor(0, 900), floor(1, 900), floor(2, 400), floor(3, 405), floor(4, 400)] } as Design;
    expect(massingParts(d)).toEqual([
      { floors: 2, areaSqm: 900 },
      { floors: 3, areaSqm: 400 },
    ]);
    expect(buildRenderPrompt({ design: d, input: plot, source: "map" })).toMatch(/2-floor podium .* 3-floor tower/);
  });

  it("uses no en or em dashes", () => {
    const text = buildRenderPrompt({ design: designs[0], input: plot, source: "street" });
    expect(text).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("render prompt by building type", () => {
  const typed = (buildingType: PlotInput["buildingType"]) => {
    const inp = { ...plot, buildingType };
    const r = computeFeasibility(inp);
    if (!r.ok) throw new Error("fixture plot should compute");
    return { inp, design: r.designs[0] };
  };

  it("has a materials line for every building type", () => {
    for (const t of ["condo", "office", "hotel", "mixed-use", "serviced-apartment"] as const) {
      const { inp, design } = typed(t);
      expect(buildRenderPrompt({ design, input: inp, source: "map" })).toMatch(/Make it real as a contemporary Bangkok /);
    }
  });

  it("gives a hotel its room count and guest-room windows", () => {
    const { inp, design } = typed("hotel");
    expect(design.rooms).toBeGreaterThan(0);
    const text = buildRenderPrompt({ design, input: inp, source: "map" });
    expect(text).toContain(`about ${design.rooms!.toLocaleString("en-US")} guest rooms`);
    expect(text).toMatch(/guest-room windows/);
  });

  it("names the teal retail floors of a mixed-use design as shop floors at the base", () => {
    const { inp, design } = typed("mixed-use");
    const shops = design.floors.filter((f) => f.use === "retail").length;
    expect(shops).toBeGreaterThan(0);
    const text = buildRenderPrompt({ design, input: inp, source: "map" });
    expect(text).toMatch(/teal/);
    expect(text).toContain(`The bottom ${shops} floor${shops === 1 ? " is a shop floor" : "s are shop floors"} at the base`);
  });

  it("does not mention teal or rooms for a condo", () => {
    const text = buildRenderPrompt({ design: designs[0], input: plot, source: "map" });
    expect(text).not.toMatch(/teal|guest rooms/);
  });
});

describe("figures beside the render", () => {
  const value = (facts: { label: string; value: string }[], label: string) => facts.find((f) => f.label === label)?.value;

  it("shows the type, floors, height, floor area, units and road of the design", () => {
    const d = designs[0];
    const facts = renderFacts(d, plot);
    expect(value(facts, "Building type")).toBe("Condo");
    expect(value(facts, "Floors")).toBe(String(d.floors.length));
    expect(value(facts, "Height")).toBe(`${+d.heightM.toFixed(1)} m`);
    expect(value(facts, "Floor area")).toBe(`${Math.round(d.totalFloorAreaSqm).toLocaleString("en-US")} sqm`);
    expect(value(facts, "Units")).toBe(d.units.toLocaleString("en-US"));
    expect(value(facts, "Road")).toBe("Sukhumvit Soi 31, 30 m wide");
  });

  it("counts rooms for a hotel and no units for an office", () => {
    for (const [type, has, hasNot] of [
      ["hotel", "Rooms", "Units"],
      ["office", "Floor area", "Units"],
    ] as const) {
      const inp = { ...plot, buildingType: type };
      const r = computeFeasibility(inp);
      if (!r.ok) throw new Error("fixture plot should compute");
      const facts = renderFacts(r.designs[0], inp);
      expect(value(facts, has)).toBeDefined();
      expect(value(facts, hasNot)).toBeUndefined();
    }
  });
});

describe("snapshot parsing", () => {
  it("reads PNG and JPEG sizes", () => {
    expect(parseSnapshot(dataUrl("image/png", png(1024, 640)))).toMatchObject({ mediaType: "image/png", width: 1024, height: 640 });
    expect(parseSnapshot(dataUrl("image/jpeg", jpeg(1024, 768)))).toMatchObject({ mediaType: "image/jpeg", width: 1024, height: 768 });
  });

  it("refuses other types, mismatched bytes, odd sizes and anything over 1 MB", () => {
    expect(parseSnapshot("not a data url")).toBeNull();
    expect(parseSnapshot(dataUrl("image/gif", png(800, 600)))).toBeNull();
    expect(parseSnapshot(dataUrl("image/png", jpeg(800, 600)))).toBeNull();
    expect(parseSnapshot(dataUrl("image/jpeg", png(800, 600)))).toBeNull();
    expect(parseSnapshot(dataUrl("image/png", png(10, 10)))).toBeNull();
    expect(parseSnapshot(dataUrl("image/png", png(9000, 600)))).toBeNull();
    expect(parseSnapshot(dataUrl("image/png", png(1024, 640, MAX_IMAGE_BYTES + 10)))).toBeNull();
  });

  it("takes a mask only as a small PNG of exactly the snapshot's size", () => {
    const snap = parseSnapshot(dataUrl("image/jpeg", jpeg(1024, 576)))!;
    expect(parseMask(dataUrl("image/png", png(1024, 576)), snap)).toMatchObject({ width: 1024, height: 576 });
    expect(parseMask(dataUrl("image/png", png(1024, 577)), snap)).toBeNull();
    expect(parseMask(dataUrl("image/jpeg", jpeg(1024, 576)), snap)).toBeNull();
    expect(parseMask(dataUrl("image/png", png(1024, 576, MAX_MASK_BYTES + 10)), snap)).toBeNull();
  });

  it("picks the nearest aspect ratio Gemini accepts", () => {
    expect(nearestAspectRatio(1024, 576)).toBe("16:9");
    expect(nearestAspectRatio(1024, 768)).toBe("4:3");
    expect(nearestAspectRatio(700, 1000)).toBe("2:3");
    expect(nearestAspectRatio(512, 512)).toBe("1:1");
  });
});

describe("model errors", () => {
  const apiError = (statusCode: number) =>
    new APICallError({ message: "x", url: "https://example.test", requestBodyValues: {}, statusCode, isRetryable: false });

  it("treats billing and quota as unavailable, and maps other failures to codes, never the message", () => {
    expect(renderErrorCode(apiError(402))).toBe("unavailable");
    expect(renderErrorCode(apiError(429))).toBe("unavailable");
    expect(renderErrorCode(apiError(500))).toBe("failed");
    expect(renderErrorCode(new NoImageGeneratedError({ responses: [] }))).toBe("no-image");
    expect(renderErrorCode(new Error("boom"))).toBe("failed");
  });
});

describe("POST /api/render", () => {
  const code = encodeInput(plot);
  const image = dataUrl("image/png", png(1024, 640));
  let ipSeq = 0;
  const post = (body: unknown, ip = `10.0.0.${++ipSeq}`) =>
    import("@/app/api/render/route").then(({ POST }) =>
      POST(
        new Request("http://localhost/api/render", {
          method: "POST",
          headers: { "content-type": "application/json", "x-real-ip": ip },
          body: typeof body === "string" ? body : JSON.stringify(body),
        }),
      ),
    );

  beforeEach(() => {
    vi.stubEnv("GEMINI_API_KEY", "test-key-not-real");
    generateImage.mockReset();
    generateImage.mockResolvedValue({ image: { mediaType: "image/png", base64: "aGVsbG8=" } });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("says unavailable without a key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const res = await post({ code, designId: designs[0].id, source: "map", image });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable" });
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("rejects bad bodies before any model call", async () => {
    expect((await post("{nope")).status).toBe(400);
    expect((await post({ code, designId: "castle", source: "map", image })).status).toBe(400);
    expect((await post({ code, designId: designs[0].id, source: "side", image })).status).toBe(400);
    expect((await post({ code, designId: designs[0].id, source: "map", image: "data:text/plain;base64,aGk=" })).status).toBe(400);
    expect((await post({ code: "garbage", designId: designs[0].id, source: "map", image })).status).toBe(400);
    expect((await post("x".repeat(MAX_BODY_BYTES + 1))).status).toBe(413);
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("sends the snapshot, the server-built prompt and a matching aspect ratio, once, with no retries", async () => {
    const res = await post({ code, designId: designs[0].id, source: "map", image });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ image: "data:image/png;base64,aGVsbG8=" });
    expect(generateImage).toHaveBeenCalledTimes(1);
    const args = generateImage.mock.calls[0][0];
    expect(args.maxRetries).toBe(0);
    expect(args.aspectRatio).toBe("3:2");
    expect(args.prompt.text).toBe(buildRenderPrompt({ design: designs[0], input: plot, source: "map" }));
    expect(Buffer.from(args.prompt.images[0]).equals(Buffer.from(png(1024, 640)))).toBe(true);
  });

  it("sends a Street View photo and its mask as two images, with the street prompt", async () => {
    const photo = dataUrl("image/jpeg", jpeg(1024, 576));
    const mask = dataUrl("image/png", png(1024, 576));
    const res = await post({ code, designId: designs[0].id, source: "street", image: photo, mask });
    expect(res.status).toBe(200);
    const args = generateImage.mock.calls[0][0];
    expect(args.maxRetries).toBe(0);
    expect(args.aspectRatio).toBe("16:9");
    expect(args.prompt.text).toBe(buildRenderPrompt({ design: designs[0], input: plot, source: "street", hasMask: true }));
    expect(args.prompt.images).toHaveLength(2);
    expect(Buffer.from(args.prompt.images[0]).equals(Buffer.from(jpeg(1024, 576)))).toBe(true);
    expect(Buffer.from(args.prompt.images[1]).equals(Buffer.from(png(1024, 576)))).toBe(true);
  });

  it("refuses a mask that does not fit, or one sent with a view other than Street View", async () => {
    const photo = dataUrl("image/jpeg", jpeg(1024, 576));
    expect((await post({ code, designId: designs[0].id, source: "street", image: photo, mask: dataUrl("image/png", png(800, 600)) })).status).toBe(400);
    expect((await post({ code, designId: designs[0].id, source: "map", image: photo, mask: dataUrl("image/png", png(1024, 576)) })).status).toBe(400);
    expect((await post({ code, designId: designs[0].id, source: "street", image: photo, mask: "data:image/png;base64,AAAA" })).status).toBe(400);
    expect(generateImage).not.toHaveBeenCalled();
  });

  it("allows 3 renders per IP per 10 minutes", async () => {
    const body = { code, designId: designs[0].id, source: "map", image };
    for (let i = 0; i < 3; i++) expect((await post(body, "10.9.9.9")).status).toBe(200);
    const res = await post(body, "10.9.9.9");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(generateImage).toHaveBeenCalledTimes(3);
  });

  it.each([402, 429])("reports a %i from the model as unavailable, without the message", async (statusCode) => {
    generateImage.mockRejectedValueOnce(
      new APICallError({ message: "secret detail", url: "https://x.test", requestBodyValues: {}, statusCode, isRetryable: false }),
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post({ code, designId: designs[0].id, source: "street", image });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "unavailable" });
    expect(JSON.stringify(spy.mock.calls)).not.toContain("secret detail");
    spy.mockRestore();
  });

  it("reports other model failures as failed", async () => {
    generateImage.mockRejectedValueOnce(new Error("boom"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post({ code, designId: designs[0].id, source: "map", image });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "failed" });
    spy.mockRestore();
  });
});
