"use client";

import { useEffect, useState } from "react";
import { motion, type PanInfo } from "motion/react";
import { useFeasibility } from "./use-feasibility";
import { useStore } from "@/lib/store";
import { Brand, Disclaimer, PlotTab } from "./panels/InputsPanel";
import { DesignsTab } from "./panels/ResultsPanel";
import { fmt } from "./panels/ui";
import { AnimatedValue, EASE } from "./motion";

type Snap = "peek" | "half" | "full";
type Tab = "answer" | "plot";

/** Height of the collapsed sheet. The map keeps its own controls above it. */
export const SHEET_PEEK_PX = 132;

const HEIGHTS: Record<Snap, string> = { peek: `${SHEET_PEEK_PX}px`, half: "52dvh", full: "88dvh" };
const ORDER: Snap[] = ["peek", "half", "full"];

const TABS: { id: Tab; label: string }[] = [
  { id: "answer", label: "Answer" },
  { id: "plot", label: "Your plot" },
];

/** The answer, peeking: what you can build, as one big number. */
function PeekAnswer() {
  const { result, lastGood, selectedDesign } = useFeasibility();
  const hasPlot = useStore((s) => s.ring.length >= 3);
  if (!hasPlot) return <p className="text-sm text-muted-foreground">Draw your plot, or try a sample plot.</p>;
  const shown = result?.ok ? result : lastGood;
  const d = selectedDesign && !selectedDesign.isReference ? selectedDesign : shown?.designs[0];
  if (!result?.ok || !d) return <p className="text-sm text-muted-foreground">Fix the plot shape to see what you can build.</p>;
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">You can build about</p>
      <p className="font-heading text-3xl leading-tight font-extrabold tabular-nums">
        <AnimatedValue value={fmt(d.totalFloorAreaSqm)} /> <span className="text-base font-bold text-muted-foreground">sqm</span>
      </p>
      <p className="truncate text-xs text-muted-foreground">
        {d.floors.length} floors, {fmt(d.heightM, 1)} m tall. Swipe up for details.
      </p>
    </div>
  );
}

export function MobileSheet() {
  const [snap, setSnap] = useState<Snap>("peek");
  const [tab, setTab] = useState<Tab>("answer");
  // A "see the rule" link opens the answer tall enough to read the rule (its Rules tab opens itself).
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (s.ruleRequest && s.ruleRequest !== prev.ruleRequest) {
          setTab("answer");
          setSnap("full");
        }
        // "Find open land" from the real-city view: the search lives in the plot tab.
        if (s.findLandRequest && s.findLandRequest !== prev.findLandRequest) {
          setTab("plot");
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
  const peek = snap === "peek";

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
          onClick={() => setSnap(peek ? "half" : "peek")}
          aria-label={peek ? "Open the results" : "Lower the results"}
          className="mb-1.5 h-5 w-14 rounded-full"
        >
          <span className="mx-auto block h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        </button>
        {peek ? (
          <button type="button" onClick={() => setSnap("half")} className="w-full text-left" aria-label="Open the results">
            <PeekAnswer />
          </button>
        ) : (
          <div role="tablist" aria-label="Sections" className="grid w-full grid-cols-2 rounded-full bg-muted p-1">
            {TABS.map((t) => {
              const on = tab === t.id;
              return (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={on}
                  onClick={() => setTab(t.id)}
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
        )}
      </motion.div>
      {!peek && (
        <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8">
          <div className="flex flex-col gap-5 pt-2">
            {tab === "plot" && (
              <>
                <Brand />
                <PlotTab />
                <Disclaimer />
              </>
            )}
            {tab === "answer" && <DesignsTab />}
          </div>
        </div>
      )}
    </motion.section>
  );
}
