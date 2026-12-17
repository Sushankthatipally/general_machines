import { readFile } from "node:fs/promises";
import path from "node:path";
import { clientIp } from "@/lib/chat/request";
import { buildLocalIndex } from "@/lib/geocode/local";
import { createGeocoder } from "@/lib/geocode/service";

export const runtime = "nodejs";

const MAX_Q = 120;

async function readData(file: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(process.cwd(), "public", "data", file), "utf8"));
}

const geocoder = createGeocoder({
  fetch: (...args) => fetch(...args),
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  loadIndex: async () =>
    buildLocalIndex(
      await readData("roads.geojson"),
      await readData("stations.geojson"),
      await readData("context-poi.json"),
    ),
});

/** GET /api/geocode?q=Siam Square, or coordinates, or a Google Maps link. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (!q || q.length > MAX_Q) return Response.json({ results: [], error: "bad-request" }, { status: 400 });
  const r = await geocoder.search(q, clientIp(req.headers));
  return Response.json(r.body, { status: r.status, headers: r.status === 429 ? { "Retry-After": "60" } : undefined });
}
