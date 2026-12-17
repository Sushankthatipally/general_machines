"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronIcon, ExternalIcon } from "../icons";
import { useFeasibility } from "../use-feasibility";
import { Notice } from "../panels/ui";
import { AnimatedValue, EASE } from "../motion";
import { DISCLAIMER, defaultAssumptions, landValue, proForma } from "@/lib/value";
import { useI18n } from "@/lib/i18n/useI18n";
import { designName } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n";
import { nearbyRoads } from "@/lib/value/nearby";
import type { BuildingTypeId } from "@/lib/types";
import type { Benchmark, LandValue, ProFormaAssumptions, ValueConfidence, ValueData } from "@/lib/value/types";
import { useValueData } from "./useValueData";

const CONF: Record<ValueConfidence, { cls: string }> = {
  official: { cls: "border-good/40 text-[color:var(--good)]" },
  secondary: { cls: "border-soon/50 text-[color:oklch(0.5_0.13_65)]" },
  listing: { cls: "border-soon/50 text-[color:oklch(0.5_0.13_65)]" },
  assumption: { cls: "border-border text-muted-foreground" },
};

function Badge({ c }: { c: ValueConfidence }) {
  const { t } = useI18n();
  return (
    <span title={t(`value.conf.${c}Title` as MessageKey)} className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-px text-[10px] font-medium ${CONF[c].cls}`}>
      {t(`value.conf.${c}` as MessageKey)}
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
  const { t } = useI18n();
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
            {t("common.reset")}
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
  const { t, thb, perWah } = useI18n();
  const m = lv.marketRange;
  return (
    <Card
      title={t("value.land")}
      aside={<span className="text-[11px] text-muted-foreground">{t("value.plotSqWah", { n: lv.plotAreaSqWah.toLocaleString("en-US", { maximumFractionDigits: 1 }) })}</span>}
    >
      <div className="space-y-4">
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">{t("value.appraisal")}</p>
            {lv.roadUsed && <Badge c={lv.roadUsed.confidence} />}
          </div>
          {lv.roadUsed && lv.appraisedValueTHB !== null && lv.appraisalPerSqWah !== null ? (
            <dl>
              <Row label={lv.roadUsed.nameEn} value={perWah(lv.appraisalPerSqWah)} />
              <Row label={t("value.appraisedPlot")} value={thb(lv.appraisedValueTHB)} strong />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">{t("value.noAppraisal")}</p>
          )}
          {lv.notes.map((n) => (
            <p key={n} className="mt-1 text-xs text-muted-foreground">
              {n}
            </p>
          ))}
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">{t("value.market")}</p>
            <Badge c={m.confidence} />
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {(["low", "mid", "high"] as const).map((k) => (
              <div key={k} className="rounded-xl bg-muted/60 px-1 py-2">
                <p className="text-[11px] text-muted-foreground">{t(k === "low" ? "value.low" : k === "mid" ? "value.mid" : "value.high")}</p>
                <p className="font-heading text-sm font-bold tabular-nums">
                  <AnimatedValue value={thb(lv.marketValueTHB[k])} />
                </p>
                <p className="text-[10px] text-muted-foreground tabular-nums">{t("value.perWahShort", { v: thb(m[k]) })}</p>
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
  const { t, thb, perWah, sqm } = useI18n();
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
    <Card title={t("value.proForma", { name: designName })} aside={<span className="text-[11px] text-muted-foreground">{t("common.estimate")}</span>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("value.landBasis")}>
          {(["market", "appraised"] as const).map((b) => (
            <button
              key={b}
              type="button"
              aria-pressed={a.landBasis === b}
              onClick={() => set("landBasis", b)}
              className={`h-8 rounded-full border text-xs font-medium transition-colors ${a.landBasis === b ? "border-primary/60 bg-accent/60 text-foreground" : "text-muted-foreground hover:bg-muted"}`}
            >
              {t(b === "market" ? "value.basisMarket" : "value.basisAppraised")}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {a.landBasis === "market" ? (
            <Field label={t("value.landPrice")} unit={t("value.unitPerWah")} value={a.marketPerSqWah} def={def.marketPerSqWah} step={5000} onChange={(v) => set("marketPerSqWah", v)} badge={data.market.confidence === "listing" ? undefined : data.market.confidence} />
          ) : (
            <Field label={t("value.factor")} unit="x" value={a.appraisedFactor} def={def.appraisedFactor} step={0.1} onChange={(v) => set("appraisedFactor", v)} />
          )}
          <Field label={t("value.construction")} unit={t("value.unitPerSqm")} value={a.constructionPerSqm} def={def.constructionPerSqm} step={500} onChange={(v) => set("constructionPerSqm", v)} badge={cBuild.confidence} />
          <Field label={t("value.softCosts")} unit={t("value.unitOfBuild")} value={Math.round(a.softCostPct * 1000) / 10} def={Math.round(def.softCostPct * 1000) / 10} step={0.5} onChange={(v) => set("softCostPct", v / 100)} />
          {sold && (
            <>
              <Field label={t("value.sellingPrice")} unit={t("value.unitPerSqm")} value={a.pricePerSqm} def={def.pricePerSqm} step={5000} onChange={(v) => set("pricePerSqm", v)} badge={cPrice?.confidence} />
              <Field label={t("value.salesCost")} unit={t("value.unitOfSales")} value={Math.round(a.salesCostPct * 1000) / 10} def={Math.round(def.salesCostPct * 1000) / 10} step={0.5} onChange={(v) => set("salesCostPct", v / 100)} />
              <Field label={t("value.targetMargin")} unit={t("value.unitOfSales")} value={Math.round(a.targetMarginPct * 1000) / 10} def={Math.round(def.targetMarginPct * 1000) / 10} step={1} onChange={(v) => set("targetMarginPct", v / 100)} />
            </>
          )}
        </div>

        <dl className="divide-y rounded-xl border px-3">
          <Row label={t("value.land")} value={thb(pf.landCostTHB)} />
          <Row label={t("value.transferFee", { pct: pct(data.fees.transferFeePct) })} value={thb(pf.acquisitionFeesTHB)} />
          <Row label={t("value.constructionOf", { area: sqm(totalFloorAreaSqm) })} value={thb(pf.constructionCostTHB)} />
          <Row label={t("value.softCosts")} value={thb(pf.softCostTHB)} />
          {pf.salesCostTHB !== null && <Row label={t("value.salesCost")} value={thb(pf.salesCostTHB)} />}
          <Row label={t("value.totalCost")} value={thb(pf.totalCostTHB)} strong />
          {pf.revenueTHB !== null && <Row label={t("value.revenueOf", { area: sqm(sellableSqm ?? 0) })} value={thb(pf.revenueTHB)} />}
          {pf.grossMarginTHB !== null && (
            <Row
              label={t("value.grossMargin")}
              value={`${neg ? `${t("value.loss")} ` : ""}${thb(pf.grossMarginTHB)}${pf.grossMarginPct !== null ? ` (${pct(pf.grossMarginPct)})` : ""}`}
              strong
            />
          )}
          {pf.residualLandValueTHB !== null && (
            <Row
              label={t("value.residual")}
              note={t("value.residualNote", { pct: pct(a.targetMarginPct) })}
              value={`${thb(pf.residualLandValueTHB)}${pf.residualPerSqWah !== null ? ` (${perWah(pf.residualPerSqWah)})` : ""}`}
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
  const { t, locale } = useI18n();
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

  if (error) return <Notice tone="amber" title={t("value.loadFailed")}>{t("value.reload")}</Notice>;
  if (!shown || !input) return <p className="text-sm text-muted-foreground">{t("value.needPlot")}</p>;
  if (!data || !lv) return <div className="h-24 animate-pulse rounded-2xl bg-muted" aria-label={t("value.loading")} />;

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
          designName={designName(selectedDesign.name, locale)}
          totalFloorAreaSqm={selectedDesign.totalFloorAreaSqm}
          sellableSqm={selectedDesign.sellableSqm}
        />
      )}
      <Card title={t("common.sources")}>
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
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-2xl border bg-card">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 p-3 text-left">
        <span>
          <span className="block text-sm font-semibold">{t("value.section")}</span>
          <span className="block text-xs text-muted-foreground">{t("value.sectionLead")}</span>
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
