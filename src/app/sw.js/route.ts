/**
 * The service worker, served at /sw.js with the build id baked in, so every deploy ships a
 * new worker with its own caches.
 *
 * - Pages (navigations): network first, the last copy is kept for offline use.
 * - /_next/static and /data: cache first. Both are fixed for a build.
 * - /api and other sites: never touched.
 * A new worker waits until the page asks it to take over (the "Update available" toast).
 */
export const dynamic = "force-static";

const VERSION = process.env.NEXT_DEPLOYMENT_ID || "dev";

const source = `
const VERSION = ${JSON.stringify(VERSION)};
const PAGES = "plotline-pages-" + VERSION;
const STATIC = "plotline-static-" + VERSION;
const DATA = "plotline-data-" + VERSION;
const KEEP = [PAGES, STATIC, DATA];

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith("plotline-") && !KEEP.includes(n)).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  if (type === "SKIP_WAITING") self.skipWaiting();
  if (type === "VERSION" && event.ports[0]) event.ports[0].postMessage(VERSION);
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, url));
  } else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, STATIC));
  } else if (url.pathname.startsWith("/data/")) {
    // Revalidate with the server once per build, so a new build never keeps old map data.
    event.respondWith(cacheFirst(new Request(request, { cache: "no-cache" }), DATA));
  }
});

async function cacheFirst(request, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.status === 200) cache.put(request, response.clone());
  return response;
}

// Pages are stored by path only: share links differ in ?p= but load the same app.
async function networkFirst(request, url) {
  const cache = await caches.open(PAGES);
  const key = url.origin + url.pathname;
  try {
    const response = await fetch(request);
    if (response.status === 200 && response.type === "basic") cache.put(key, response.clone());
    return response;
  } catch (error) {
    const hit = (await cache.match(key)) || (await cache.match(url.origin + "/"));
    if (hit) return hit;
    throw error;
  }
}
`;

export function GET() {
  return new Response(source, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
}
