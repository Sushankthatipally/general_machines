"use client";

import { useEffect, useState } from "react";
import { motion, type PanInfo } from "motion/react";
import { useFeasibility } from "./use-feasibility";
import { useStore } from "@/lib/store";
import { Brand, Disclaimer, PlotTab } from "./panels/InputsPanel";
import { DesignsTab, RulesTab } from "./panels/ResultsPanel";
import { PermitsList } from "./panels/Permits";
import { fmt } from "./panels/ui";
import { EASE } from "./motion";

type Snap = "peek" | "half" | "full";
type Tab = "plot" | "designs" | "rules" | "permits";

/** Height of the collapsed sheet. The map keeps its own controls above it. */
export const SHEET_PEEK_PX = 132;

const HEIGHTS: Record<Snap, string> = { peek: `${SHEET_PEEK_PX}px`, half: "52dvh", full: "88dvh" };
const ORDER: Snap[] = ["peek", "half", "full"];

const TABS: { id: Tab; label: string }[] = [
  { id: "plot", label: "Plot" },
  { id: "designs", label: "Designs" },
  { id: "rules", label: "Rules" },
  { id: "permits", label: "Permits" },
];

/** One-line summary shown in the collapsed sheet. */
function PeekSummary() {
  const { result, selectedDesign } = useFeasibility();
  const hasPlot = useStore((s) => s.ring.length >= 3);
  if (!hasPlot) return <p className="text-sm text-muted-foreground">Draw your plot, or try the sample plot.</p>;
  if (!result?.ok || !selectedDesign) return <p className="text-sm text-muted-foreground">Fix the plot shape to see results.</p>;
  return (
    <p className="truncate text-sm">
      <span className="font-heading font-bold">{selectedDesign.name}</span>
      <span className="text-muted-foreground">
        {" "}
        {fmt(selectedDesign.totalFloorAreaSqm)} sqm, {fmt(selectedDesign.heightM, 1)} m, max {fmt(result.metrics.maxFloorAreaSqm)} sqm
      </span>
    </p>
  );
}

export function MobileSheet() {
  const [snap, setSnap] = useState<Snap>("peek");
  const [tab, setTab] = useState<Tab>("designs");
  // A tap on a "why" note elsewhere opens the Rules tab, tall enough to read the rule.
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (s.ruleRequest && s.ruleRequest !== prev.ruleRequest) {
          setTab("rules");
          setSnap("full");
        }
      }),
    [],
  );

  const step = (dir: 1 | -1) => {
    const i = ORDER.indexOf(snap) + dir;
    setSnap(ORDER[Math.max(0, Math.min(ORDER.length - 1, i))]);
  };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y < -40 || info.velocity.y < -400) step(1);
    else if (info.offset.y > 40 || info.velocity.y > 400) step(-1);
  };

  return (
    <motion.section
      aria-label="Results"
      className="fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-3xl border-t bg-card shadow-[0_-8px_30px_rgba(0,0,0,0.12)]"
      initial={false}
      animate={{ height: HEIGHTS[snap] }}
      transition={{ duration: 0.28, ease: EASE }}
    >
      <motion.div
        className="flex shrink-0 cursor-grab touch-none flex-col items-center px-4 pt-2 pb-2 active:cursor-grabbing"
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={0.15}
        onDragEnd={onDragEnd}
      >
        <button
          type="button"
          onClick={() => setSnap(snap === "peek" ? "half" : "peek")}
          aria-label={snap === "peek" ? "Open the results" : "Lower the results"}
          className="mb-2 h-5 w-14 rounded-full"
        >
          <span className="mx-auto block h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        </button>
        <div role="tablist" aria-label="Sections" className="grid w-full grid-cols-4 rounded-full bg-muted p-1">
          {TABS.map((t) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={on}
                onClick={() => {
                  setTab(t.id);
                  if (snap === "peek") setSnap("half");
                }}
                className={`relative rounded-full py-1.5 text-sm transition-colors ${on ? "font-medium text-foreground" : "text-muted-foreground"}`}
              >
                {on && (
                  <motion.span
                    layoutId="sheet-tab"
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-card shadow-sm"
                    transition={{ duration: 0.22, ease: EASE }}
                  />
                )}
                <span className="relative">{t.label}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 w-full min-w-0">
          <PeekSummary />
        </div>
      </motion.div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8">
        <div className="flex flex-col gap-5 pt-2">
          {tab === "plot" && (
            <>
              <Brand />
              <PlotTab />
              <Disclaimer />
            </>
          )}
          {tab === "designs" && <DesignsTab />}
          {tab === "rules" && <RulesTab />}
          {tab === "permits" && <PermitsList />}
        </div>
      </div>
    </motion.section>
  );
}
