"use client";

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
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
        selected ? "border-primary/60 bg-accent/60 ring-1 ring-primary/30" : "bg-card hover:border-foreground/20"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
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
      <dl className="mt-2.5 grid grid-cols-4 gap-2 text-xs">
        <div>
          <dt className="text-muted-foreground">Floor area</dt>
          <dd className="font-heading text-sm font-bold tabular-nums">{fmt(design.totalFloorAreaSqm)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">FAR</dt>
          <dd className="font-heading text-sm font-bold tabular-nums">{design.far.toFixed(2)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Height</dt>
          <dd className="font-heading text-sm font-bold tabular-nums">{fmt(design.heightM, 1)} m</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Floors</dt>
          <dd className="font-heading text-sm font-bold tabular-nums">{design.floors.length}</dd>
        </div>
      </dl>
      {!design.isReference && !design.passes && failing && (
        <p className="mt-2 text-xs font-medium text-[color:var(--overdue)]">Fails: {failing}</p>
      )}
    </button>
  );
}

function StateNotices({ shown }: { shown: OkResult | null }) {
  const { result } = useFeasibility();
  const roads = useStore((s) => s.roads);
  const disabled = useStore((s) => s.disabledRules);
  const enableAllRules = useStore((s) => s.enableAllRules);
  const missingWidth = roads.some((r) => r.widthM === null || r.widthM <= 0);
  const noBuildable = shown && Object.values(shown.envelopes).every((e) => !e.available || e.slices.every((sl) => sl.areaSqm <= 0));
  return (
    <div className="space-y-2">
      {result && !result.ok && (
        <Notice tone="red" title={result.error.message}>
          Fix the shape on the map. The last valid result is shown dimmed until then.
        </Notice>
      )}
      {roads.length === 0 && (
        <Notice tone="amber" title="Pick the road your plot faces">
          Click that edge on the map. Road setbacks and the height limit need it.
        </Notice>
      )}
      {roads.length > 0 && missingWidth && (
        <Notice tone="amber" title="Enter the road width">
          A road edge has no width yet, so its rules are not applied.
        </Notice>
      )}
      {disabled.length > 0 && (
        <Notice tone="amber" title={`${disabled.length} ${disabled.length === 1 ? "rule" : "rules"} ignored: results are not a legal envelope`}>
          <button
            type="button"
            onClick={() => {
              enableAllRules();
              toast.success("Every rule is back on");
            }}
            className="font-medium text-foreground underline underline-offset-2">
            Turn every rule back on
          </button>
        </Notice>
      )}
      {noBuildable && (
        <Notice tone="red" title="Setbacks leave no buildable area">
          The plot is too small or too narrow once the required distances are kept clear.
        </Notice>
      )}
      {shown?.warnings.map((w) => (
        <Notice key={w} tone="grey" title={w} />
      ))}
    </div>
  );
}

export function ResultsPanel() {
  const { result, lastGood, selectedDesign } = useFeasibility();
  const hasPlot = useStore((s) => s.ring.length >= 3);
  const selectDesign = useStore((s) => s.selectDesign);
  const shown = result?.ok ? result : lastGood;
  const invalid = !!result && !result.ok;

  return (
    <aside className="w-full shrink-0 space-y-5 overflow-y-auto border-t bg-background/80 p-5 min-[1280px]:w-[400px] min-[1280px]:border-t-0 min-[1280px]:border-l">
      {!hasPlot ? (
        <EmptyState />
      ) : (
        <>
          <StateNotices shown={shown} />
          {shown && (
            <div className={`space-y-5 transition-opacity ${invalid ? "pointer-events-none opacity-45" : ""}`} aria-disabled={invalid}>
              <section aria-labelledby="designs-h">
                <h2 id="designs-h" className="mb-2 text-sm font-semibold">
                  Concept designs
                </h2>
                <div className="space-y-2">
                  {[...shown.designs, shown.reference].map((d) => (
                    <DesignCard
                      key={d.id}
                      design={d}
                      selected={(selectedDesign?.id ?? shown.designs[0]?.id) === d.id}
                      onSelect={() => selectDesign(d.id)}
                    />
                  ))}
                </div>
              </section>
              {selectedDesign && (
                <>
                  <Checklist design={selectedDesign} />
                  <FloorTable design={selectedDesign} plotAreaSqm={shown.metrics.plotAreaSqm} />
                </>
              )}
              <RulesList result={shown} />
            </div>
          )}
        </>
      )}
    </aside>
  );
}
