"use client";

import { useEffect, useState } from "react";
import { motion, type PanInfo } from "motion/react";
import { useFeasibility } from "./use-feasibility";
import { useStore } from "@/lib/store";
import { Brand, Disclaimer, PlotTab } from "./panels/InputsPanel";
import { DesignsTab } from "./panels/ResultsPanel";
import { fmt } from "./panels/ui";
import { AnimatedValue, EASE } from "./motion";
import { useI18n } from "@/lib/i18n/useI18n";
import type { MessageKey } from "@/lib/i18n";

type Snap = "peek" | "half" | "full";
type Tab = "answer" | "plot";

/** Height of the collapsed sheet. The map keeps its own controls above it. */
export const SHEET_PEEK_PX = 132;

const HEIGHTS: Record<Snap, string> = { peek: `${SHEET_PEEK_PX}px`, half: "52dvh", full: "88dvh" };
const ORDER: Snap[] = ["peek", "half", "full"];

const TABS: { id: Tab; label: MessageKey }[] = [
  { id: "answer", label: "sheet.answer" },
  { id: "plot", label: "ui.yourPlot" },
];

/** The answer, peeking: what you can build, as one big number. */
function PeekAnswer() {
  const { result, lastGood, selectedDesign } = useFeasibility();
  const hasPlot = useStore((s) => s.ring.length >= 3);
  const { t, locale, metres } = useI18n();
  if (!hasPlot) return <p className="text-sm text-muted-foreground">{t("ui.drawOrSample")}</p>;
  const shown = result?.ok ? result : lastGood;
  const d = selectedDesign && !selectedDesign.isReference ? selectedDesign : shown?.designs[0];
  if (!result?.ok || !d) return <p className="text-sm text-muted-foreground">{t("ui.fixShape")}</p>;
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{t("ui.youCanBuild")}</p>
      <p className="font-heading text-3xl leading-tight font-extrabold tabular-nums">
        <AnimatedValue value={fmt(d.totalFloorAreaSqm)} /> <span className="text-base font-bold text-muted-foreground">{locale === "th" ? "ตร.ม." : "sqm"}</span>
      </p>
      <p className="truncate text-xs text-muted-foreground">
        {t("sheet.peekLine", { floors: d.floors.length, height: metres(d.heightM, 1) })}
      </p>
    </div>
  );
}

export function MobileSheet() {
  const { t } = useI18n();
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

  // Tell the map how much the sheet covers, so it keeps the plot in the strip above it. At full height
  // the map is hidden anyway, so it keeps the half-height framing.
  useEffect(() => {
    if (snap === "full") return;
    useStore.getState().setSheetInset(snap === "peek" ? SHEET_PEEK_PX : Math.round(window.innerHeight * 0.52));
  }, [snap]);
  useEffect(() => () => useStore.getState().setSheetInset(0), []);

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
      aria-label={t("sheet.results")}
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
          aria-label={t(peek ? "sheet.open" : "sheet.lower")}
          // A 44 px tall, wide target for a thumb; the visible grip stays small.
          className="-mt-2 mb-0 grid h-11 w-24 place-items-center rounded-full"
        >
          <span className="mx-auto block h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        </button>
        {peek ? (
          <button type="button" onClick={() => setSnap("half")} className="w-full text-left" aria-label={t("sheet.open")}>
            <PeekAnswer />
          </button>
        ) : (
          <div role="tablist" aria-label={t("sheet.sections")} className="grid w-full grid-cols-2 rounded-full bg-muted p-1">
            {TABS.map((x) => {
              const on = tab === x.id;
              return (
                <button
                  key={x.id}
                  role="tab"
                  type="button"
                  aria-selected={on}
                  onClick={() => setTab(x.id)}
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
                  <span className="relative">{t(x.label)}</span>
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
