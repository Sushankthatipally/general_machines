"use client";

import { useStore, type RoadEdgeDraft } from "@/lib/store";
import type { WidthSource } from "@/lib/types";
import { edgeLengthM } from "../map/geo";
import { RoadIcon, XIcon } from "../icons";
import { useFeasibility } from "../use-feasibility";

const SOURCE_LABEL: Record<WidthSource, string> = {
  "osm-width": "From OpenStreetMap width, plus footpaths",
  "osm-lanes": "Estimated from lane count",
  "road-class": "Estimated from road type",
  manual: "Entered by you",
};

function RoadRow({ road, lengthM }: { road: RoadEdgeDraft; lengthM: number }) {
  const setRoadWidth = useStore((s) => s.setRoadWidth);
  const toggleRoadEdge = useStore((s) => s.toggleRoadEdge);
  const id = `road-width-${road.edgeIndex}`;
  const missing = road.widthM === null;
  return (
    <li className={`rounded-2xl border p-3 ${missing ? "border-soon/60 bg-soon/8" : "bg-card"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">
            {road.roadName ?? `Edge ${road.edgeIndex + 1}`}
          </p>
          <p className="text-xs text-muted-foreground">Frontage {lengthM.toFixed(1)} m</p>
        </div>
        <button
          type="button"
          onClick={() => toggleRoadEdge(road.edgeIndex)}
          className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          aria-label={`Unmark edge ${road.edgeIndex + 1} as a road`}
        >
          <XIcon width={14} height={14} />
        </button>
      </div>
      <label htmlFor={id} className="mt-2.5 block text-xs text-muted-foreground">
        Road width, right-of-way incl. footpaths
      </label>
      <div className="mt-1 flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={1}
          max={200}
          step={0.5}
          placeholder="Enter width"
          value={road.widthM ?? ""}
          onChange={(e) => {
            const v = e.target.value === "" ? null : Number(e.target.value);
            setRoadWidth(road.edgeIndex, v !== null && Number.isFinite(v) ? v : null);
          }}
          className="h-9 w-28 rounded-xl border bg-background px-3 font-heading text-base font-bold tabular-nums focus-visible:outline-2"
        />
        <span className="text-sm text-muted-foreground">m</span>
      </div>
      <p className={`mt-1.5 text-xs ${missing ? "font-medium text-[color:var(--soon)]" : "text-muted-foreground"}`}>
        {missing ? "No mapped road nearby. Enter the width to apply the road rules." : SOURCE_LABEL[road.widthSource]}
      </p>
    </li>
  );
}

export function RoadEdges() {
  // The ring the result belongs to, so frontages update with the result, not on every drag frame.
  const { ring } = useFeasibility();
  const roads = useStore((s) => s.roads);
  if (ring.length < 3) return null;
  return (
    <section aria-labelledby="roads-h">
      <h2 id="roads-h" className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <RoadIcon /> Road frontage
      </h2>
      {roads.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-3 text-sm text-muted-foreground">
          Pick the road your plot faces: click that edge on the map.
        </p>
      ) : (
        <ul className="space-y-2">
          {roads
            .filter((r) => r.edgeIndex >= 0 && r.edgeIndex < ring.length)
            .map((r) => (
              <RoadRow
                key={r.edgeIndex}
                road={r}
                lengthM={edgeLengthM(ring[r.edgeIndex], ring[(r.edgeIndex + 1) % ring.length])}
              />
            ))}
        </ul>
      )}
    </section>
  );
}
