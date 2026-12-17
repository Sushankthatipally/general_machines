"use client";

import { useState } from "react";
import { useStore, type RoadEdgeDraft } from "@/lib/store";
import { edgeLengthM } from "../map/geo";
import { RoadIcon, XIcon } from "../icons";
import { useFeasibility } from "../use-feasibility";
import { useI18n } from "@/lib/i18n/useI18n";
import type { MessageKey } from "@/lib/i18n";


/** "Nakhon Chai Si Road, 12.5 m wide" on one line; Edit opens the width, its source and remove. */
function RoadRow({ road, lengthM }: { road: RoadEdgeDraft; lengthM: number }) {
  const setRoadWidth = useStore((s) => s.setRoadWidth);
  const toggleRoadEdge = useStore((s) => s.toggleRoadEdge);
  const missing = road.widthM === null;
  const [editing, setEditing] = useState(false);
  const open = editing || missing;
  const id = `road-width-${road.edgeIndex}`;
  const { t, metres } = useI18n();
  const name = road.roadName ?? t("road.unnamed");
  return (
    <li className={`rounded-xl ${missing ? "bg-soon/10 p-2.5" : ""}`}>
      <div className="flex items-center gap-2 text-sm">
        <RoadIcon className="shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate">
          <span className="font-medium">{name}</span>
          <span className="text-muted-foreground">{missing ? t("road.widthNeeded") : t("road.wide", { width: metres(road.widthM ?? 0, (road.widthM ?? 0) % 1 ? 1 : 0) })}</span>
        </p>
        {!missing && (
          <button
            type="button"
            onClick={() => setEditing(!editing)}
            aria-expanded={open}
            aria-controls={id}
            className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
          >
            {t(editing ? "road.done" : "ui.edit")}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 space-y-1.5 pl-6">
          <div className="flex items-center gap-2">
            <label htmlFor={id} className="sr-only">
              {t("road.widthLabel")}
            </label>
            <input
              id={id}
              type="number"
              inputMode="decimal"
              min={1}
              max={200}
              step={0.5}
              placeholder={t("road.widthPlaceholder")}
              value={road.widthM ?? ""}
              onChange={(e) => {
                const v = e.target.value === "" ? null : Number(e.target.value);
                setRoadWidth(road.edgeIndex, v !== null && Number.isFinite(v) ? v : null);
              }}
              className="h-8 w-24 rounded-lg border bg-background px-2.5 font-heading text-sm font-bold tabular-nums focus-visible:outline-2"
            />
            <span className="text-xs text-muted-foreground">{t("road.widthUnit")}</span>
          </div>
          <p className={`text-xs ${missing ? "font-medium text-[color:var(--soon)]" : "text-muted-foreground"}`}>
            {missing ? t("road.noMapped") : t(`road.src.${road.widthSource}` as MessageKey)}
            {t("road.frontage", { length: metres(lengthM, 1) })}
          </p>
          <button
            type="button"
            onClick={() => toggleRoadEdge(road.edgeIndex)}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            <XIcon width={12} height={12} /> {t("road.notRoad")}
          </button>
        </div>
      )}
    </li>
  );
}

export function RoadEdges() {
  // The ring the result belongs to, so frontages update with the result, not on every drag frame.
  const { ring } = useFeasibility();
  const roads = useStore((s) => s.roads);
  const { t } = useI18n();
  if (ring.length < 3) return null;
  if (roads.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-xl bg-soon/10 px-2.5 py-2 text-sm">
        <RoadIcon className="shrink-0" /> {t("road.pickEdge")}
      </p>
    );
  }
  return (
    <ul className="space-y-1.5" aria-label={t("road.list")}>
      {roads
        .filter((r) => r.edgeIndex >= 0 && r.edgeIndex < ring.length)
        .map((r) => (
          <RoadRow key={r.edgeIndex} road={r} lengthM={edgeLengthM(ring[r.edgeIndex], ring[(r.edgeIndex + 1) % ring.length])} />
        ))}
    </ul>
  );
}
