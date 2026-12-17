"use client";

import { Check, MapPin, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { PlotProposal } from "@/lib/chat/plot-request";
import { m } from "@/lib/chat/format";
import { plotAt } from "@/lib/geometry/plotAt";
import { nearestRoad, type NearbyRoad } from "@/lib/roadsNearby";
import { USES } from "@/lib/rules/y8";
import { useStore } from "@/lib/store";
import type { LngLat } from "@/lib/types";
import { zoneStatus } from "../map/geo";

/**
 * A plot the chat proposes. Shows where it goes and which road it would face, and makes it only
 * when the user taps Make.
 */
export function PlotCard({ proposal }: { proposal: PlotProposal }) {
  const pin = useStore((s) => s.pin);
  const mapCenter = useStore((s) => s.mapCenter);
  const makePlot = useStore((s) => s.makePlot);
  const zone = useStore((s) => s.zone);
  // Frozen when the plot is made: making it clears the pin, which would change "at your pin".
  const [made, setMade] = useState<{ where: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const atPin = proposal.at === "pin" && pin !== null;
  const center = atPin ? pin : mapCenter;
  const road = center ? nearestRoad(center) : null;
  const size = proposal.widthM && proposal.depthM ? { widthM: proposal.widthM, depthM: proposal.depthM } : { areaSqm: proposal.areaSqm };
  // The same outline makePlot will draw, checked against the ย.8 outline before the user commits.
  const zoneNote = center ? zoneWarning(center, size, road, zone) : null;
  const where = made?.where ?? (atPin ? "at your pin" : "in the middle of the map");
  const facing = road ? `facing ${road.roadName ?? "the nearest road"} ${m(road.widthM)}` : "no road found nearby, so mark it after";
  const type = proposal.buildingType ? `, ${USES[proposal.buildingType].label.toLowerCase()}` : "";

  function make() {
    if (!center) return;
    const r = makePlot({ center, ...size, ...(proposal.buildingType ? { buildingType: proposal.buildingType } : {}) });
    if (r.ok) {
      setError(null);
      setMade({
        where,
        text:
          r.roadWidthM !== undefined
            ? `Made, facing ${r.roadName ?? "the nearest road"} ${m(r.roadWidthM)}.`
            : "Made. No road found nearby: click the edge that faces the road.",
      });
    } else {
      setError(r.reason);
    }
  }

  return (
    <div className="space-y-2 rounded-2xl border border-primary/25 bg-primary/5 p-3 text-xs">
      <div className="flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <MapPin className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {proposal.size} plot {where}
            {type}
          </p>
          <p className="text-muted-foreground">{made?.text ?? (center ? facing : "Move the map or drop a pin first.")}</p>
        </div>
        <button
          type="button"
          disabled={!center || made !== null}
          onClick={make}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 font-medium text-primary-foreground transition-[filter,opacity] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        >
          {made ? <Check className="size-3.5" aria-hidden /> : null}
          {made ? "Made" : "Make it"}
        </button>
      </div>
      {zoneNote && !made && (
        <p className="flex items-center gap-1.5 rounded-xl border border-soon/50 bg-soon/10 px-2.5 py-1.5 text-foreground">
          <TriangleAlert className="size-3.5 shrink-0 text-[color:oklch(0.55_0.14_65)]" aria-hidden />
          {zoneNote}
        </p>
      )}
      {error && <p className="rounded-xl border border-overdue/40 bg-overdue/8 px-2.5 py-1.5 text-foreground">{error}</p>}
    </div>
  );
}

function zoneWarning(
  center: LngLat,
  size: { widthM: number; depthM: number } | { areaSqm: number },
  road: NearbyRoad | null,
  zone: GeoJSON.FeatureCollection | null,
): string | null {
  try {
    const { ring } = plotAt({ center, ...size, ...(road ? { road } : {}) });
    const z = zoneStatus(ring, zone);
    if (z === "outside") return "Outside the ย.8 zone we cover; results use ย.8 rules.";
    if (z === "partly") return "Partly outside the ย.8 zone we cover; results use ย.8 rules.";
  } catch {
    // A bad size is reported by makePlot when the user taps Make.
  }
  return null;
}
