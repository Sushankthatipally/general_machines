"use client";

import { useStore } from "@/lib/store";
import { LogoMark } from "../icons";
import { ringAreaSqm } from "../map/geo";
import { RoadEdges } from "./RoadEdges";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

export function InputsPanel() {
  const ring = useStore((s) => s.ring);
  const hasPlot = ring.length >= 3;
  return (
    <aside className="flex w-full shrink-0 flex-col gap-5 overflow-y-auto border-b bg-background/80 p-5 min-[1280px]:w-[340px] min-[1280px]:border-r min-[1280px]:border-b-0">
      <header className="flex items-center gap-2.5">
        <LogoMark />
        <div>
          <p className="font-heading text-lg leading-none font-extrabold tracking-tight">
            Plotline<span className="text-primary">.</span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">What you can build on a Bangkok plot</p>
        </div>
      </header>

      <section aria-labelledby="plot-h">
        <h2 id="plot-h" className="mb-2 text-sm font-semibold">
          Your plot
        </h2>
        {hasPlot ? (
          <div className="rounded-2xl border bg-card p-3">
            <p className="font-heading text-2xl font-extrabold tabular-nums">
              {fmt(ringAreaSqm(ring))} <span className="text-sm font-semibold text-muted-foreground">sqm</span>
            </p>
            <p className="text-xs text-muted-foreground">
              {ring.length} corners, zone ย.8 high-density residential
            </p>
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed p-3 text-sm text-muted-foreground">
            Draw your plot on the map, or try the sample plot.
          </p>
        )}
      </section>

      <RoadEdges />
    </aside>
  );
}
