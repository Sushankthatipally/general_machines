"use client";

import { LandPlot, MapPin, Navigation } from "lucide-react";
import { useState } from "react";
import { landAnswer } from "@/lib/chat/land-request";
import { outsideDemoArea } from "@/lib/geocode/area";
import { useI18n } from "@/lib/i18n/useI18n";
import { useStore } from "@/lib/store";
import { LandCard } from "./LandCard";
import { PlotCard } from "./PlotCard";

type Place = { name: string; label: string; lng: number; lat: number };

/** Where the chat flew the map, with the two next steps: find open land there, or make a plot there. */
export function GotoCard({ place }: { place: Place }) {
  const setPin = useStore((s) => s.setPin);
  const { t } = useI18n();
  const [next, setNext] = useState<"land" | "plot" | null>(null);
  const far = outsideDemoArea(place);

  function choose(n: "land" | "plot") {
    // Both searches and the plot card work from the pin, so put it on the place first.
    setPin([place.lng, place.lat]);
    setNext(n);
  }

  const btn =
    "inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 font-medium transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50";
  return (
    <div className="space-y-2">
      <div className="space-y-2 rounded-2xl border border-primary/25 bg-primary/5 p-3 text-xs">
        <p className="flex items-start gap-2 text-sm font-medium">
          <Navigation className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0">{place.label}</span>
        </p>
        {far && <p className="rounded-xl border border-soon/50 bg-soon/10 px-2.5 py-1.5">{t("search.outside")}</p>}
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btn} disabled={next !== null} onClick={() => choose("land")}>
            <LandPlot className="size-3.5 text-primary" aria-hidden />
            {t("chat.goto.findLand")}
          </button>
          <button type="button" className={btn} disabled={next !== null} onClick={() => choose("plot")}>
            <MapPin className="size-3.5 text-primary" aria-hidden />
            {t("chat.goto.make1rai")}
          </button>
        </div>
      </div>
      {next === "land" && <LandCard query={landAnswer("", { hasPin: true }).land!} />}
      {next === "plot" && <PlotCard proposal={{ at: "pin", areaSqm: 1600, size: "1 rai (1,600 sqm)" }} />}
    </div>
  );
}
