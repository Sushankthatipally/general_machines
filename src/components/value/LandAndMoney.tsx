"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronIcon, ExternalIcon } from "../icons";
import { useFeasibility } from "../use-feasibility";
import { Notice } from "../panels/ui";
import { AnimatedValue, EASE } from "../motion";
import { DISCLAIMER, defaultAssumptions, landValue, proForma } from "@/lib/value";
import { formatPerWah, formatTHB } from "@/lib/value/format";
import { nearbyRoads } from "@/lib/value/nearby";
import type { BuildingTypeId } from "@/lib/types";
import type { Benchmark, LandValue, ProFormaAssumptions, ValueConfidence, ValueData } from "@/lib/value/types";
import { useValueData } from "./useValueData";

const CONF: Record<ValueConfidence, { label: string; cls: string; title: string }> = {
  official: { label: "Official", cls: "border-good/40 text-[color:var(--good)]", title: "Read from the official Treasury table" },
  secondary: { label: "Secondary source", cls: "border-soon/50 text-[color:oklch(0.5_0.13_65)]", title: "From a press report of the official table, not the table itself" },
  listing: { label: "Asking prices", cls: "border-soon/50 text-[color:oklch(0.5_0.13_65)]", title: "From property listings. Closed prices are usually lower" },
  assumption: { label: "Placeholder", cls: "border-border text-muted-foreground", title: "No public source found. Replace with your own figure" },
};

function Badge({ c }: { c: ValueConfidence }) {
  const b = CONF[c];
  return (
    <span title={b.title} className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-px text-[10px] font-medium ${b.cls}`}>
      {b.label}
    </span>
  );
}

function Card({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border bg-card">
      <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-3 py-1.5">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        {aside}
      </div>
      <div className="p-3">{children}</div>
    </section>
  );
}

function Row({ label, value, strong, note }: { label: string; value: string; strong?: boolean; note?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1 text-sm ${strong ? "font-semibold" : ""}`}>
      <dt className="min-w-0 text-muted-foreground">
        {label}
        {note && <span className="block text-[11px] font-normal">{note}</span>}
      </dt>
      <dd className="shrink-0 font-heading tabular-nums">
        <AnimatedValue value={value} />
      </dd>
    </div>
  );
}

/** A number field with its unit and a reset link once it differs from the default. */
function Field({
  label,
  unit,
  value,
  def,
  onChange,
  badge,
  step = 1,
}: {
  label: string;
  unit: string;
  value: number;
  def: number;
  onChange: (v: number) => void;
  badge?: ValueConfidence;
  step?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(value);
  const changed = value !== def;
  return (
    <label className="block text-xs">
      <span className="mb-1 flex items-center justify-between gap-2 text-muted-foreground">
        <span className="flex items-center gap-1.5">
          {label}
          {badge === "assumption" && <Badge c="assumption" />}
        </span>
        {changed && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              setDraft(null);
              onChange(def);
            }}
            className="font-medium text-foreground underline underline-offset-2"
          >
            Reset
          </button>
        )}
      </span>
      <span className="flex h-9 items-center rounded-xl border bg-background pr-2.5 pl-3 focus-within:ring-2 focus-within:ring-primary/40">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step={step}
          value={shown}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = parseFloat(e.target.value);
            if (Number.isFinite(n) && n >= 0) onChange(n);
          }}
          onBlur={() => setDraft(null)}
          className="min-w-0 flex-1 bg-transparent text-sm tabular-nums outline-none"
        />
        <span className="shrink-0 pl-2 text-muted-foreground">{unit}</span>
      </span>
    </label>
  );
}

function LandCard({ lv }: { lv: LandValue }) {
  const m = lv.marketRange;
  return (
    <Card title="Land" aside={<span className="text-[11px] text-muted-foreground">{lv.plotAreaSqWah.toLocaleString("en-US", { maximumFractionDigits: 1 })} sq wah</span>}>
      <div className="space-y-4">
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Official appraisal</p>
            {lv.roadUsed && <Badge c={lv.roadUsed.confidence} />}
          </div>
          {lv.roadUsed && lv.appraisedValueTHB !== null && lv.appraisalPerSqWah !== null ? (
            <dl>
              <Row label={lv.roadUsed.nameEn} value={formatPerWah(lv.appraisalPerSqWah)} />
              <Row label="Appraised value of this plot" value={formatTHB(lv.appraisedValueTHB)} strong />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No appraisal rate found for the roads near this plot.</p>
          )}
          {lv.notes.map((n) => (
            <p key={n} className="mt-1 text-xs text-muted-foreground">
              {n}
            </p>
          ))}
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Market value of this plot</p>
            <Badge c={m.confidence} />
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {(["low", "mid", "high"] as const).map((k) => (
              <div key={k} className="rounded-xl bg-muted/60 px-1 py-2">
                <p className="text-[11px] text-muted-foreground capitalize">{k}</p>
                <p className="font-heading text-sm font-bold tabular-nums">
                  <AnimatedValue value={formatTHB(lv.marketValueTHB[k])} />
                </p>
                <p className="text-[10px] text-muted-foreground tabular-nums">{formatTHB(m[k])} / wah</p>
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">{m.note}</p>
        </div>
      </div>
    </Card>
  );
}

const SOLD: BuildingTypeId[] = ["condo", "mixed-use"];
const pct = (n: number) => `${(Math.round(n * 1000) / 10).toString()}%`;

function ProFormaCard({ data, lv, type, designName, totalFloorAreaSqm, sellableSqm }: {
  data: ValueData;
  lv: LandValue;
  type: BuildingTypeId;
  designName: string;
  totalFloorAreaSqm: number;
  sellableSqm?: number;
}) {
  const def = useMemo(() => defaultAssumptions(type, data), [type, data]);
  const [a, setA] = useState<ProFormaAssumptions>(def);
  const set = <K extends keyof ProFormaAssumptions>(k: K, v: ProFormaAssumptions[K]) => setA((p) => ({ ...p, [k]: v }));
  const sold = SOLD.includes(type);
  const plotAreaSqm = lv.plotAreaSqWah * 4;
  const pf = proForma({ totalFloorAreaSqm, sellableSqm }, type, { plotAreaSqm, appraisedValueTHB: lv.appraisedValueTHB }, a, data.fees.transferFeePct);
  const cBuild: Benchmark = data.construction[type];
  const cPrice = data.sellingPrice[type];
  const neg = (pf.grossMarginTHB ?? 0) < 0;

  return (
    <Card title={`Quick pro forma: ${designName}`} aside={<span className="text-[11px] text-muted-foreground">Estimate</span>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Land cost basis">
          {(["market", "appraised"] as const).map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={a.landBasis === b}
              onClick={() => set("landBasis", b)}
              className={`h-8 rounded-full border text-xs font-medium transition-colors ${a.landBasis === b ? "border-primary/60 bg-accent/60 text-foreground" : "text-muted-foreground hover:bg-muted"}`}
            >
              {b === "market" ? "Market price" : "Appraised value x factor"}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {a.landBasis === "market" ? (
            <Field label="Land price" unit="฿/sq wah" value={a.marketPerSqWah} def={def.marketPerSqWah} step={5000} onChange={(v) => set("marketPerSqWah", v)} badge={data.market.confidence === "listing" ? undefined : data.market.confidence} />
          ) : (
            <Field label="Factor on appraisal" unit="x" value={a.appraisedFactor} def={def.appraisedFactor} step={0.1} onChange={(v) => set("appraisedFactor", v)} />
          )}
          <Field label="Construction" unit="฿/sqm" value={a.constructionPerSqm} def={def.constructionPerSqm} step={500} onChange={(v) => set("constructionPerSqm", v)} badge={cBuild.confidence} />
          <Field label="Soft costs" unit="% of build" value={Math.round(a.softCostPct * 1000) / 10} def={Math.round(def.softCostPct * 1000) / 10} step={0.5} onChange={(v) => set("softCostPct", v / 100)} />
          {sold && (
            <>
              <Field label="Selling price" unit="฿/sqm" value={a.pricePerSqm} def={def.pricePerSqm} step={5000} onChange={(v) => set("pricePerSqm", v)} badge={cPrice?.confidence} />
              <Field label="Sales cost" unit="% of sales" value={Math.round(a.salesCostPct * 1000) / 10} def={Math.round(def.salesCostPct * 1000) / 10} step={0.5} onChange={(v) => set("salesCostPct", v / 100)} />
              <Field label="Target margin" unit="% of sales" value={Math.round(a.targetMarginPct * 1000) / 10} def={Math.round(def.targetMarginPct * 1000) / 10} step={1} onChange={(v) => set("targetMarginPct", v / 100)} />
            </>
          )}
        </div>

        <dl className="divide-y rounded-xl border px-3">
          <Row label="Land" value={formatTHB(pf.landCostTHB)} />
          <Row label={`Transfer fee (${pct(data.fees.transferFeePct)} of appraised)`} value={formatTHB(pf.acquisitionFeesTHB)} />
          <Row label={`Construction, ${totalFloorAreaSqm.toLocaleString("en-US")} sqm`} value={formatTHB(pf.constructionCostTHB)} />
          <Row label="Soft costs" value={formatTHB(pf.softCostTHB)} />
          {pf.salesCostTHB !== null && <Row label="Sales cost" value={formatTHB(pf.salesCostTHB)} />}
          <Row label="Total cost" value={formatTHB(pf.totalCostTHB)} strong />
          {pf.revenueTHB !== null && <Row label={`Revenue, ${(sellableSqm ?? 0).toLocaleString("en-US")} sqm sellable`} value={formatTHB(pf.revenueTHB)} />}
          {pf.grossMarginTHB !== null && (
            <Row
              label="Gross margin"
              value={`${neg ? "Loss " : ""}${formatTHB(pf.grossMarginTHB)}${pf.grossMarginPct !== null ? ` (${pct(pf.grossMarginPct)})` : ""}`}
              strong
            />
          )}
          {pf.residualLandValueTHB !== null && (
            <Row
              label="Residual land value"
              note={`What land could cost and still leave a ${pct(a.targetMarginPct)} margin`}
              value={`${formatTHB(pf.residualLandValueTHB)}${pf.residualPerSqWah !== null ? ` (${formatPerWah(pf.residualPerSqWah)})` : ""}`}
              strong
            />
          )}
        </dl>

        {pf.notes.map((n) => (
          <p key={n} className="text-xs text-muted-foreground">
            {n}
          </p>
        ))}
      </div>
    </Card>
  );
}

/** Land value and a quick pro forma for the selected design. */
export function LandAndMoneyList() {
  const { ring, result, lastGood, input, selectedDesign } = useFeasibility();
  const { data, lines, error } = useValueData();
  const shown = result?.ok ? result : lastGood;

  const lv = useMemo(() => {
    if (!data || !shown || !input) return null;
    return landValue(
      {
        plotAreaSqm: shown.metrics.plotAreaSqm,
        frontageRoads: input.roads.map((r) => r.roadName).filter((n): n is string => !!n),
        nearbyRoads: nearbyRoads(ring, lines),
      },
      data,
    );
  }, [data, shown, input, ring, lines]);

  if (error) return <Notice tone="amber" title="Land value data did not load">Reload the page to try again.</Notice>;
  if (!shown || !input) return <p className="text-sm text-muted-foreground">Draw a valid plot to see land value and costs.</p>;
  if (!data || !lv) return <div className="h-24 animate-pulse rounded-2xl bg-muted" aria-label="Loading land value" />;

  const ids = new Set(lv.sources.map((s) => s.id));
  for (const id of ["treasury-portal", "nation-extension", "transfer-fees"]) ids.add(id);
  const sources = data.sources.filter((s) => ids.has(s.id));

  return (
    <div className="space-y-3">
      <Notice tone="grey" title={DISCLAIMER}>
        {data.round}.
      </Notice>
      <LandCard lv={lv} />
      {selectedDesign && (
        <ProFormaCard
          key={`${input.buildingType}`}
          data={data}
          lv={lv}
          type={input.buildingType}
          designName={selectedDesign.name}
          totalFloorAreaSqm={selectedDesign.totalFloorAreaSqm}
          sellableSqm={selectedDesign.sellableSqm}
        />
      )}
      <Card title="Sources">
        <ul className="space-y-2 text-xs">
          {sources.map((s) => (
            <li key={s.id}>
              <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 font-medium text-foreground underline decoration-border underline-offset-2">
                <span>{s.title}</span>
                <ExternalIcon width={11} height={11} className="mt-0.5 shrink-0" />
              </a>
              <p className="text-muted-foreground">
                {s.publisher}, {s.date}. {s.note}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/** Collapsible section for the desktop results panel. */
export function LandAndMoneySection() {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-2xl border bg-card">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 p-3 text-left">
        <span>
          <span className="block text-sm font-semibold">Land and money</span>
          <span className="block text-xs text-muted-foreground">Land price, appraisal and a quick developer pro forma.</span>
        </span>
        <ChevronIcon className={`shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE }}
            className="overflow-hidden"
          >
            <div className="border-t p-3">
              <LandAndMoneyList />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
