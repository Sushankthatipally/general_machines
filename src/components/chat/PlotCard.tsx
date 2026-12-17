"use client";

import { Check, MapPin, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { PlotProposal } from "@/lib/chat/plot-request";
import { m } from "@/lib/chat/format";
import { plotAt } from "@/lib/geometry/plotAt";
import { nearestRoad, type NearbyRoad } from "@/lib/roadsNearby";
import { typeName, type T } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/useI18n";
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
  const { locale, t } = useI18n();
  // Frozen when the plot is made: making it clears the pin, which would change "at your pin".
  const [made, setMade] = useState<{ where: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const atPin = proposal.at === "pin" && pin !== null;
  const center = atPin ? pin : mapCenter;
  const road = center ? nearestRoad(center) : null;
  const size = proposal.widthM && proposal.depthM ? { widthM: proposal.widthM, depthM: proposal.depthM } : { areaSqm: proposal.areaSqm };
  // The same outline makePlot will draw, checked against the ย.8 outline before the user commits.
  const zoneNote = center ? zoneWarning(center, size, road, zone, t) : null;
  const where = made?.where ?? t(atPin ? "chat.plot.atPin" : "chat.plot.mapCenter");
  const facing = road
    ? t("chat.plot.facing", { road: road.roadName ?? t("chat.plot.nearestRoad"), width: m(road.widthM) })
    : t("chat.plot.noRoad");
  const type = proposal.buildingType ? `, ${typeName(proposal.buildingType, locale).toLowerCase()}` : "";

  function make() {
    if (!center) return;
    const r = makePlot({ center, ...size, ...(proposal.buildingType ? { buildingType: proposal.buildingType } : {}) });
    if (r.ok) {
      setError(null);
      setMade({
        where,
        text:
          r.roadWidthM !== undefined
            ? t("chat.plot.madeFacing", { road: r.roadName ?? t("chat.plot.nearestRoad"), width: m(r.roadWidthM) })
            : t("chat.plot.madeNoRoad"),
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
            {t("chat.plot.title", { size: proposal.size, where })}
            {type}
          </p>
          <p className="text-muted-foreground">{made?.text ?? (center ? facing : t("chat.plot.needCenter"))}</p>
        </div>
        <button
          type="button"
          disabled={!center || made !== null}
          onClick={make}
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 font-medium text-primary-foreground transition-[filter,opacity] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
        >
          {made ? <Check className="size-3.5" aria-hidden /> : null}
          {made ? t("chat.plot.made") : t("chat.plot.make")}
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
  t: T,
): string | null {
  try {
    const { ring } = plotAt({ center, ...size, ...(road ? { road } : {}) });
    const z = zoneStatus(ring, zone);
    if (z === "outside") return t("chat.plot.outside");
    if (z === "partly") return t("chat.plot.partly");
  } catch {
    // A bad size is reported by makePlot when the user taps Make.
  }
  return null;
}
