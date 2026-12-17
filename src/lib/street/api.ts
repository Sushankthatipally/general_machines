/**
 * Google Map Tiles API, Street View part, called from the browser with the referrer-restricted
 * key. One session per open viewer. Tiles are drawn into a canvas held only while the viewer is
 * open; nothing is stored.
 */
import type { LngLat, RoadEdge } from "../types";
import {
  PANO_ZOOM,
  SEARCH_RADIUS_M,
  choosePano,
  roadProbes,
  tileGrid,
  tileOrder,
  uniquePanoIds,
  type PanoMeta,
} from "./pano";

const BASE = "https://tile.googleapis.com/v1";
/** Panoramas looked up in detail to choose from. Each is one metadata call. */
const MAX_CANDIDATES = 3;
const TILE_CONCURRENCY = 6;

/** A refused key or quota ("refused"), or anything else ("failed"). */
export class StreetViewError extends Error {
  constructor(readonly kind: "refused" | "failed") {
    super(kind);
  }
}

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, init);
  if (res.status === 401 || res.status === 403 || res.status === 429) throw new StreetViewError("refused");
  if (!res.ok) throw new StreetViewError("failed");
  return (await res.json()) as T;
}

export async function createSession(key: string, signal?: AbortSignal): Promise<string> {
  const body = await call<{ session: string }>(`${BASE}/createSession?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mapType: "streetview", language: "en-US", region: "TH" }),
    signal,
  });
  return body.session;
}

export async function panoMetadata(session: string, key: string, panoId: string, signal?: AbortSignal): Promise<PanoMeta> {
  const q = new URLSearchParams({ session, key, panoId });
  const m = await call<PanoMeta>(`${BASE}/streetview/metadata?${q}`, { signal });
  return { ...m, links: m.links ?? [] };
}

/** The panorama in front of the plot's road edges, or null when none is within 50 m. */
export async function findPano(
  session: string,
  key: string,
  ring: LngLat[],
  roads: RoadEdge[],
  signal?: AbortSignal,
): Promise<PanoMeta | null> {
  const probes = roadProbes(ring, roads);
  if (!probes.length) return null;
  const q = new URLSearchParams({ session, key });
  const { panoIds = [] } = await call<{ panoIds?: string[] }>(`${BASE}/streetview/panoIds?${q}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ locations: probes.map(({ lat, lng }) => ({ lat, lng })), radius: SEARCH_RADIUS_M }),
    signal,
  });
  const ids = uniquePanoIds(panoIds, MAX_CANDIDATES);
  if (!ids.length) return null;
  const metas = await Promise.all(ids.map((id) => panoMetadata(session, key, id, signal)));
  return choosePano(metas, probes);
}

/**
 * Draws the panorama at PANO_ZOOM into a canvas, tile by tile, calling onTile after each so
 * the view can refresh. Resolves with the canvas when every tile has been tried; tiles that
 * fail stay black. Rejects only if every tile failed.
 */
export async function loadPanorama(
  session: string,
  key: string,
  meta: PanoMeta,
  lookHeading: number,
  canvas: HTMLCanvasElement,
  onTile: () => void,
  signal?: AbortSignal,
): Promise<void> {
  const grid = tileGrid(meta, PANO_ZOOM);
  canvas.width = grid.width;
  canvas.height = grid.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new StreetViewError("failed");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, grid.width, grid.height);

  const queue = tileOrder(grid, meta.heading, lookHeading);
  let loaded = 0;
  let refused = false;
  const worker = async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      if (signal?.aborted) return;
      const q = new URLSearchParams({ session, key, panoId: meta.panoId });
      try {
        const res = await fetch(`${BASE}/streetview/tiles/${PANO_ZOOM}/${t.x}/${t.y}?${q}`, { signal });
        if (res.status === 401 || res.status === 403 || res.status === 429) refused = true;
        if (!res.ok) continue;
        const bmp = await createImageBitmap(await res.blob());
        ctx.drawImage(bmp, t.x * meta.tileWidth, t.y * meta.tileHeight);
        bmp.close();
        loaded++;
        onTile();
      } catch {
        // A tile that fails to load stays black; the rest of the view still works.
        if (signal?.aborted) return;
      }
    }
  };
  await Promise.all(Array.from({ length: TILE_CONCURRENCY }, worker));
  if (!loaded && !signal?.aborted) throw new StreetViewError(refused ? "refused" : "failed");
}
