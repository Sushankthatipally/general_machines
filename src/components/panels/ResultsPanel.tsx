"use client";

import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import type { Design } from "@/lib/types";
import { useFeasibility, type OkResult } from "../use-feasibility";
import { loadSample } from "../map/MapOverlay";
import { CheckIcon, CubeIcon, PenIcon, SparkIcon, XIcon } from "../icons";
import { Checklist } from "./Checklist";
import { FloorTable } from "./FloorTable";
import { RulesList } from "./RulesList";
import { Notice, fmt } from "./ui";
import { ArButton } from "../ar/ArButton";
import { RenderButton } from "../render/RenderButton";
import { PermitsSection } from "./Permits";
import { AnimatedValue, EASE, rise } from "../motion";

function EmptyState() {
  const setMode = useStore((s) => s.setMode);
  return (
    <div className="flex flex-col items-start gap-3 rounded-3xl border bg-card p-5 shadow-xl shadow-black/5">
      <span className="grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
        <CubeIcon width={22} height={22} />
      </span>
      <div>
        <p className="font-heading text-xl font-extrabold tracking-tight">Draw your plot</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Outline your land on the map and pick the road it faces. You will see the rules that apply, the space a building may fill, and two
          designs that fit.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode("drawing")}
          className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <PenIcon /> Draw your plot
        </button>
        <button type="button" onClick={loadSample} className="inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm transition-colors hover:bg-muted">
          <SparkIcon /> Try the sample plot
        </button>
      </div>
    </div>
  );
}

function counted(d: Design) {
  const scored = d.checks.filter((c) => c.status === "pass" || c.status === "fail");
  return { pass: scored.filter((c) => c.status === "pass").length, total: scored.length };
}

function DesignCard({ design, selected, onSelect }: { design: Design; selected: boolean; onSelect: () => void }) {
  const { pass, total } = counted(design);
  const failing = design.failReason ?? design.checks.find((c) => c.status === "fail")?.label;
  return (
    <motion.button
      layout="position"
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.18, ease: EASE }}
      className={`relative w-full rounded-2xl border p-3.5 text-left transition-colors ${
        selected ? "border-primary/60" : "bg-card hover:border-foreground/20"
      }`}
    >
      {selected && (
        <motion.span
          layoutId="design-selected"
          aria-hidden="true"
          className="absolute inset-0 -z-0 rounded-2xl bg-accent/60 ring-1 ring-primary/30"
          transition={{ duration: 0.25, ease: EASE }}
        />
      )}
      <div className="relative flex items-start justify-between gap-2">
        <p className="font-heading text-base font-bold">{design.name}</p>
        {design.isReference ? (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">For comparison</span>
        ) : design.passes ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-good/12 px-2 py-0.5 text-[11px] font-semibold text-[color:var(--good)]">
            <CheckIcon width={12} height={12} strokeWidth={2.6} /> {pass} of {total} pass
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-overdue/12 px-2 py-0.5 text-[11px] font-semibold text-[color:var(--overdue)]">
            <XIcon width={12} height={12} strokeWidth={2.6} /> {pass} of {total} pass
          </span>
        )}
      </div>
      <dl className="relative mt-2.5 grid grid-cols-4 gap-2 text-xs">
        <div>
          <dt className="text-muted-foreground">Floor area</dt>
          <dd className="font-heading text-sm font-bold tabular-nums">
            <AnimatedValue value={fmt(design.totalFloorAreaSqm)} />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">FAR</dt>
          <dd className="font-heading text-sm font-bold tabular-nums">
            <AnimatedValue value={design.far.toFixed(2)} />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Height</dt>
          <dd className="font-heading text-sm font-bold tabular-nums">
            <AnimatedValue value={`${fmt(design.heightM, 1)} m`} />
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Floors</dt>
          <dd className="font-heading text-sm font-bold tabular-nums">
            <AnimatedValue value={String(design.floors.length)} />
          </dd>
        </div>
      </dl>
      {!design.isReference && !design.passes && failing && (
        <p className="relative mt-2 text-xs font-medium text-[color:var(--overdue)]">Fails: {failing}</p>
      )}
    </motion.button>
  );
}

function StateNotices({ shown }: { shown: OkResult | null }) {
  const { result } = useFeasibility();
  const roads = useStore((s) => s.roads);
  const disabled = useStore((s) => s.disabledRules);
  const enableAllRules = useStore((s) => s.enableAllRules);
  const site = useStore((s) => s.site);
  const toggleRoadEdge = useStore((s) => s.toggleRoadEdge);
  const missingWidth = roads.some((r) => r.widthM === null || r.widthM <= 0);
  const noBuildable = shown && Object.values(shown.envelopes).every((e) => !e.available || e.slices.every((sl) => sl.areaSqm <= 0));
  const items: { key: string; node: React.ReactNode }[] = [];
  for (const c of site.roadsCrossing) {
    const frontage = c.frontage;
    const alreadyFrontage = frontage && roads.some((r) => r.edgeIndex === frontage.edgeIndex);
    items.push({
      key: `road-${c.name}`,
      node: (
        <Notice tone="red" title={`This plot crosses ${c.name}. A plot cannot include a public road; draw within one block.`}>
          {frontage && !alreadyFrontage && (
            <button
              type="button"
              onClick={() => toggleRoadEdge(frontage.edgeIndex, frontage)}
              className="font-medium text-foreground underline underline-offset-2"
            >
              Use {c.name} as the frontage on edge {frontage.edgeIndex + 1}
            </button>
          )}
        </Notice>
      ),
    });
  }
  if (site.water) {
    items.push({
      key: "water",
      node: (
        <Notice tone="red" title="This plot includes water (river or canal).">
          Move the corners onto dry land; water cannot be built on.
        </Notice>
      ),
    });
  }
  if (result && !result.ok) {
    items.push({
      key: "invalid",
      node: (
        <Notice tone="red" title={result.error.message}>
          Fix the shape on the map. The last valid result is shown dimmed until then.
        </Notice>
      ),
    });
  }
  if (roads.length === 0) {
    items.push({
      key: "no-road",
      node: (
        <Notice tone="amber" title="Pick the road your plot faces">
          Click that edge on the map. Road setbacks and the height limit need it.
        </Notice>
      ),
    });
  } else if (missingWidth) {
    items.push({
      key: "no-width",
      node: (
        <Notice tone="amber" title="Enter the road width">
          A road edge has no width yet, so its rules are not applied.
        </Notice>
      ),
    });
  }
  if (disabled.length > 0) {
    items.push({
      key: "ignored",
      node: (
        <Notice tone="amber" title={`${disabled.length} ${disabled.length === 1 ? "rule" : "rules"} ignored: results are not a legal envelope`}>
          <button
            type="button"
            onClick={() => {
              enableAllRules();
              toast.success("Every rule is back on");
            }}
            className="font-medium text-foreground underline underline-offset-2"
          >
            Turn every rule back on
          </button>
        </Notice>
      ),
    });
  }
  if (noBuildable) {
    items.push({
      key: "no-area",
      node: (
        <Notice tone="red" title="Setbacks leave no buildable area">
          The plot is too small or too narrow once the required distances are kept clear.
        </Notice>
      ),
    });
  }
  for (const w of shown?.warnings ?? []) items.push({ key: `w-${w}`, node: <Notice tone="grey" title={w} /> });

  return (
    <div className="space-y-2">
      <AnimatePresence initial={false}>
        {items.map((it) => (
          <motion.div key={it.key} layout {...rise}>
            {it.node}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** Notices, design cards, the selected design's checklist and floor table. */
export function DesignsTab({ withRules = false }: { withRules?: boolean }) {
  const { ring, input, result, lastGood, selectedDesign } = useFeasibility();
  const hasPlot = useStore((s) => s.ring.length >= 3);
  const selectDesign = useStore((s) => s.selectDesign);
  const shown = result?.ok ? result : lastGood;
  const siteBlocked = useStore((s) => s.site.roadsCrossing.length > 0 || s.site.water);
  // A shape the engine rejects, or a site that is not a real plot (road or water inside), dims the designs.
  const invalid = (!!result && !result.ok) || siteBlocked;

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!hasPlot ? (
        <motion.div key="empty" {...rise}>
          <EmptyState />
        </motion.div>
      ) : (
        <motion.div key="results" className="space-y-5" {...rise}>
          <StateNotices shown={shown} />
          {shown && (
            <div className={`space-y-5 transition-opacity ${invalid ? "pointer-events-none opacity-45" : ""}`} aria-disabled={invalid}>
              <section aria-labelledby="designs-h">
                <h2 id="designs-h" className="mb-2 text-sm font-semibold">
                  Concept designs
                </h2>
                <div className="space-y-2">
                  {[...shown.designs, shown.reference].map((d) => {
                    const isSelected = (selectedDesign?.id ?? shown.designs[0]?.id) === d.id;
                    return (
                      <div key={d.id} className="space-y-2">
                        <DesignCard design={d} selected={isSelected} onSelect={() => selectDesign(d.id)} />
                        {isSelected && (
                          <div className="flex flex-wrap justify-end gap-2">
                            <RenderButton design={d} input={input ?? undefined} />
                            <ArButton design={d} plotRing={ring} envelope={shown.envelopes[d.regime]} input={input ?? undefined} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
              <AnimatePresence mode="wait" initial={false}>
                {selectedDesign && (
                  <motion.div key={selectedDesign.id} className="space-y-5" {...rise}>
                    <Checklist design={selectedDesign} />
                    <FloorTable design={selectedDesign} plotAreaSqm={shown.metrics.plotAreaSqm} />
                  </motion.div>
                )}
              </AnimatePresence>
              {withRules && <RulesList result={shown} />}
              {withRules && <PermitsSection />}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The rules list on its own, for the mobile sheet. */
export function RulesTab() {
  const { result, lastGood } = useFeasibility();
  const shown = result?.ok ? result : lastGood;
  if (!shown) return <p className="text-sm text-muted-foreground">Draw a plot to see the rules that apply to it.</p>;
  return <RulesList result={shown} />;
}

export function ResultsPanel() {
  return (
    <aside className="w-full shrink-0 overflow-y-auto border-t bg-background/80 p-5 min-[1280px]:w-[400px] min-[1280px]:border-t-0 min-[1280px]:border-l">
      <DesignsTab withRules />
    </aside>
  );
}
