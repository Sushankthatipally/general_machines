import { describe, expect, it, vi } from "vitest";
import { buildLocalIndex, searchLocal } from "@/lib/geocode/local";
import { createGeocoder, type GeocoderDeps } from "@/lib/geocode/service";
import { GET } from "@/app/api/geocode/route";

const roads = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "ถนนสามเสน", name_th: "ถนนสามเสน", name_en: "Samsen Road" },
      geometry: { type: "LineString", coordinates: [[100.51, 13.78], [100.512, 13.782], [100.514, 13.784]] },
    },
  ],
};
const stations = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { name: "Bearing", name_en: "Bearing", network: "BTS" }, geometry: { type: "Point", coordinates: [100.6018, 13.6612] } },
    { type: "Feature", properties: { name: "Siam", name_en: "Siam", network: "BTS" }, geometry: { type: "Point", coordinates: [100.5342, 13.7456] } },
    { type: "Feature", properties: { name: "Ari", name_th: "อารีย์", name_en: "Ari", network: "BTS", line: "Sukhumvit Line" }, geometry: { type: "Point", coordinates: [100.5346, 13.7797] } },
  ],
};
const poi = { pois: [{ id: "n/1", cat: "hospital", kind: "hospital", lng: 100.5267, lat: 13.7674, name: "Ramathibodi Hospital", nameTh: "โรงพยาบาลรามาธิบดี" }] };

const photonHit = {
  features: [
    {
      geometry: { coordinates: [100.5343, 13.7455] },
      properties: { name: "Siam Square", osm_key: "place", osm_value: "neighbourhood", district: "Pathum Wan", city: "Bangkok", country: "Thailand" },
    },
  ],
};
const nominatimHit = [{ name: "Siam Square", display_name: "Siam Square, Pathum Wan, Bangkok, Thailand", lat: "13.7455", lon: "100.5343", category: "place", type: "neighbourhood" }];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function setup(fetchImpl: (url: string) => Response | Promise<Response>) {
  let t = 1_000_000;
  const fetch = vi.fn(async (url: string | URL | Request) => fetchImpl(String(url)));
  const sleep = vi.fn(async (ms: number) => {
    t += ms;
  });
  const deps: GeocoderDeps = {
    fetch: fetch as unknown as typeof globalThis.fetch,
    now: () => t,
    sleep,
    loadIndex: async () => buildLocalIndex(roads, stations, poi),
  };
  return { geo: createGeocoder(deps), fetch, sleep, tick: (ms: number) => (t += ms) };
}

describe("local names", () => {
  it("finds roads, stations and places from our own data, in Thai or English", () => {
    const index = buildLocalIndex(roads, stations, poi);
    expect(searchLocal("samsen", index)[0]).toMatchObject({ name: "Samsen Road", kind: "road" });
    expect(searchLocal("สามเสน", index)[0]).toMatchObject({ name: "Samsen Road" });
    expect(searchLocal("Ari BTS", index)[0]).toMatchObject({ name: "Ari", kind: "station", lng: 100.5346, lat: 13.7797 });
    expect(searchLocal("ramathibodi", index)[0]).toMatchObject({ kind: "place" });
    expect(searchLocal("nowhere at all", index)).toEqual([]);
    // A short name only matches whole words, so "Ari" does not find "Bearing".
    expect(searchLocal("Ari BTS", index).map((r) => r.name)).toEqual(["Ari"]);
    // A longer query that only contains a local name is left to the geocoder: Siam Square is not Siam BTS.
    expect(searchLocal("Siam Square", index)).toEqual([]);
    expect(searchLocal("siam", index)[0]).toMatchObject({ name: "Siam" });
  });
});

describe("geocoder", () => {
  it("answers coordinates without calling anyone", async () => {
    const { geo, fetch } = setup(() => json(photonHit));
    const r = await geo.search("13.78, 100.51", "1.1.1.1");
    expect(r.status).toBe(200);
    expect(r.body.results[0]).toMatchObject({ kind: "coordinates", lat: 13.78, lng: 100.51 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("asks Photon first with a generic user agent and a Bangkok bias, our own names first", async () => {
    const { geo, fetch } = setup(() => json(photonHit));
    const r = await geo.search("Ari", "1.1.1.1");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/^https:\/\/photon\.komoot\.io\/api\/\?/);
    expect(url).toMatch(/lat=13\.75/);
    expect(url).toMatch(/lon=100\.5/);
    expect(url).toMatch(/limit=6/);
    expect((init.headers as Record<string, string>)["User-Agent"]).toBe("Plotline/1.0");
    expect(r.body.results[0]).toMatchObject({ name: "Ari", source: "local" });
    expect(r.body.results.some((x) => x.source === "photon" && x.name === "Siam Square")).toBe(true);
  });

  it("drops repeated results from the geocoder", async () => {
    const twice = { features: [...photonHit.features, ...photonHit.features] };
    const { geo } = setup(() => json(twice));
    const r = await geo.search("Siam Square", "1.1.1.1");
    expect(r.body.results.filter((x) => x.name === "Siam Square")).toHaveLength(1);
  });

  it("falls back to Nominatim when Photon fails, in Thai and English, within Thailand", async () => {
    const { geo, fetch } = setup((url) => (url.includes("photon") ? json({}, 503) : json(nominatimHit)));
    const r = await geo.search("Siam Square", "1.1.1.1");
    const nom = fetch.mock.calls.map((c) => String(c[0])).find((u) => u.includes("nominatim"))!;
    expect(nom).toMatch(/accept-language=th%2Cen/);
    expect(nom).toMatch(/countrycodes=th/);
    expect(r.body.results[0]).toMatchObject({ name: "Siam Square", source: "nominatim", lat: 13.7455, lng: 100.5343 });
  });

  it("keeps Nominatim to one request a second", async () => {
    const { geo, sleep } = setup((url) => (url.includes("photon") ? json({}, 503) : json(nominatimHit)));
    await geo.search("Siam Square", "1.1.1.1");
    await geo.search("Siam Paragon", "1.1.1.1");
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it("caches answers for a day", async () => {
    const { geo, fetch, tick } = setup(() => json(photonHit));
    await geo.search("Siam Square", "1.1.1.1");
    await geo.search("siam square ", "1.1.1.2");
    expect(fetch).toHaveBeenCalledTimes(1);
    tick(24 * 3600_000 + 1);
    await geo.search("Siam Square", "1.1.1.3");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("limits each address to 10 searches a minute", async () => {
    const { geo } = setup(() => json(photonHit));
    for (let i = 0; i < 10; i++) expect((await geo.search(`place ${i}`, "9.9.9.9")).status).toBe(200);
    expect((await geo.search("place 11", "9.9.9.9")).status).toBe(429);
    expect((await geo.search("place 11", "8.8.8.8")).status).toBe(200);
  });

  it("still answers from our own names when both services are down", async () => {
    const { geo } = setup(() => {
      throw new Error("offline");
    });
    const r = await geo.search("Ari", "1.1.1.1");
    expect(r.status).toBe(200);
    expect(r.body.results[0]).toMatchObject({ name: "Ari", source: "local" });
    expect(r.body.offline).toBe(true);
  });
});

describe("GET /api/geocode", () => {
  it("refuses an empty or very long query", async () => {
    expect((await GET(new Request("http://x/api/geocode?q="))).status).toBe(400);
    expect((await GET(new Request(`http://x/api/geocode?q=${"a".repeat(200)}`))).status).toBe(400);
  });

  it("answers coordinates", async () => {
    const res = await GET(new Request("http://x/api/geocode?q=13.7875,100.5125"));
    expect(res.status).toBe(200);
    expect((await res.json()).results[0]).toMatchObject({ kind: "coordinates", lat: 13.7875, lng: 100.5125 });
  });
});
