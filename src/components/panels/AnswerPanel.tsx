"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link2 } from "lucide-react";
import { useStore } from "@/lib/store";
import { explainLimits } from "@/lib/explain";
import type { BuildingTypeId, Design } from "@/lib/types";
import { useFeasibility, type OkResult } from "../use-feasibility";
import { copyLink } from "../map/MapOverlay";
import { LineShareButton } from "@/lib/i18n/LineShareButton";
import { useI18n } from "@/lib/i18n/useI18n";
import { designName, reasonText, ruleName, typeName } from "@/lib/i18n";
import { ArButton } from "../ar/ArButton";
import { RenderButton } from "../render/RenderButton";
import { AnimatedValue, EASE } from "../motion";
import { Checklist } from "./Checklist";
import { FloorTable } from "./FloorTable";
import { RulesList } from "./RulesList";
import { PermitsList } from "./Permits";
import { LandAndMoneyList } from "../value/LandAndMoney";
import { SiteContextList } from "../context/SiteContext";
import { ReportButton } from "../report/ReportButton";
import { Notice, StatusPill, fmt } from "./ui";

/** How the answer names the building type, inside a sentence. */
const TYPE_WORD: Record<BuildingTypeId, string> = {
  condo: "condo",
  "serviced-apartment": "serviced apartment",
  "mixed-use": "shops with condo above",
  hotel: "hotel",
  office: "office",
};

/** The design the answer talks about: the selected one, or the last real one while the legal limit is shown. */
function useHeroDesign(shown: OkResult): { hero: Design | undefined; legalOn: boolean } {
  const { selectedDesign } = useFeasibility();
  const realId = useStore((s) => s.realDesignId);
  const legalOn = !!selectedDesign?.isReference;
  const hero = legalOn ? (shown.designs.find((d) => d.id === realId) ?? shown.designs[0]) : (selectedDesign ?? shown.designs[0]);
  return { hero, legalOn };
}

/** The answer in one card: the floor area you can build, what that building is, and the one thing that limits it. */
export function AnswerCard({ shown, compact = false }: { shown: OkResult; compact?: boolean }) {
  const { input } = useFeasibility();
  const { t, locale, metres } = useI18n();
  const buildingType = useStore((s) => s.buildingType);
  const showRule = useStore((s) => s.showRule);
  const { hero } = useHeroDesign(shown);
  const why = useMemo(() => {
    if (!input || !hero) return null;
    try {
      const list = explainLimits(shown, input);
      return list.find((e) => e.topic === "floor-area" && e.designId === hero.id) ?? list.find((e) => e.topic === "height") ?? null;
    } catch {
      return null;
    }
  }, [shown, input, hero]);
  if (!hero) return null;
  const high = hero.regime === "high-rise";
  const count = hero.rooms ? t("answer.rooms", { count: fmt(hero.rooms) }) : hero.units ? t("answer.units", { count: fmt(hero.units) }) : "";
  const failed = hero.checks.find((c) => c.status === "fail");
  // The engine's fail reason is English; in Thai name the failing rule instead.
  const failing = hero.passes ? null : locale === "th" && failed ? ruleName(failed.ruleId, locale) : (hero.failReason ?? failed?.label);
  return (
    <section aria-labelledby="answer-h" className="rounded-3xl border bg-card p-5 shadow-xl shadow-black/5">
      <h2 id="answer-h" className="text-sm text-muted-foreground">
        {t("ui.youCanBuild")}
      </h2>
      <p className="mt-0.5 font-heading text-4xl leading-none font-extrabold tracking-tight tabular-nums">
        <AnimatedValue value={fmt(hero.totalFloorAreaSqm)} /> <span className="text-xl font-bold text-muted-foreground">{locale === "th" ? "ตร.ม." : "sqm"}</span>
      </p>
      <p className="mt-2 text-sm">
        {t("answer.line", {
          floors: hero.floors.length,
          height: metres(hero.heightM, 1),
          high: high ? t("answer.highRise") : "",
          count,
          type: locale === "th" ? typeName(buildingType, locale) : TYPE_WORD[buildingType],
        })}
      </p>
      {!compact && failing && <p className="mt-1.5 text-sm font-medium text-[color:var(--overdue)]">{t("answer.fails", { reason: failing })}</p>}
      {!compact && why && (
        <p className="mt-3 border-t pt-3 text-sm leading-snug text-muted-foreground">
          <span className="font-medium text-foreground">{t("ui.why")} </span>
          {reasonText(why, hero.name, locale)}{" "}
          {why.ruleId && (
            <button
              type="button"
              onClick={() => showRule(why.ruleId)}
              className="font-medium whitespace-nowrap text-primary underline-offset-2 hover:underline"
            >
              {t("ui.seeRule")}
            </button>
          )}
        </p>
      )}
    </section>
  );
}

/** The two designs side by side, and a switch to show the legal limit instead. */
export function DesignPicker({ shown }: { shown: OkResult }) {
  const selectDesign = useStore((s) => s.selectDesign);
  const { hero, legalOn } = useHeroDesign(shown);
  const { t, locale, metres, sqm } = useI18n();
  return (
    <section aria-label={t("ui.designs")} className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {shown.designs.map((d) => {
          const on = !legalOn && hero?.id === d.id;
          const count = d.rooms
            ? t("design.rooms", { count: fmt(d.rooms) })
            : d.units
              ? t("design.units", { count: fmt(d.units) })
              : sqm(d.totalFloorAreaSqm);
          return (
            <button
              key={d.id}
              type="button"
              aria-pressed={on}
              onClick={() => selectDesign(d.id)}
              className={`relative rounded-2xl border p-3 text-left transition-colors ${on ? "border-primary/60 bg-primary/6" : "bg-card hover:border-foreground/20"}`}
            >
              <span className="flex items-start justify-between gap-1">
                <span className="text-sm font-semibold">{designName(d.name, locale)}</span>
                <StatusPill status={d.passes ? "pass" : "fail"} label={t(d.passes ? "ui.fits" : "ui.fails")} />
              </span>
              <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
                {t("ui.floorsHeight", { floors: d.floors.length, height: metres(d.heightM, 1) })}
              </span>
              <span className="block text-xs text-muted-foreground tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>
      <LegalLimitSwitch shown={shown} legalOn={legalOn} backTo={hero?.id} />
    </section>
  );
}

function LegalLimitSwitch({ shown, legalOn, backTo }: { shown: OkResult; legalOn: boolean; backTo?: string }) {
  const selectDesign = useStore((s) => s.selectDesign);
  const toggle = () => selectDesign(legalOn ? ((backTo as Design["id"]) ?? shown.designs[0].id) : shown.reference.id);
  const { t, sqm } = useI18n();
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 px-1 text-sm">
      <span>
        {t("ui.legalLimit")}
        <span className="block text-xs text-muted-foreground">{t("ui.legalLimitLead", { area: sqm(shown.reference.totalFloorAreaSqm) })}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={legalOn}
        aria-label={t("ui.legalLimit")}
        onClick={toggle}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${legalOn ? "bg-primary" : "bg-input"}`}
      >
        <span className={`absolute top-0.5 left-0 size-4 rounded-full bg-white shadow transition-transform ${legalOn ? "translate-x-4" : "translate-x-0.5"}`} />
      </button>
    </label>
  );
}

/** Real-life view, AR and Copy link for the design on screen. */
export function Actions({ shown }: { shown: OkResult }) {
  const { ring, input, selectedDesign } = useFeasibility();
  const { t, locale } = useI18n();
  const d = selectedDesign ?? shown.designs[0];
  if (!d) return null;
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-full border bg-card px-3 text-sm transition-colors hover:bg-muted";
  return (
    <div className="flex flex-wrap gap-2">
      <RenderButton design={d} input={input ?? undefined} />
      <ArButton design={d} plotRing={ring} envelope={shown.envelopes[d.regime]} input={input ?? undefined} />
      <ReportButton input={input ?? undefined} designId={d.id} />
      <button type="button" onClick={copyLink} aria-label={t("ui.copyLink")} title={t("ui.copyLink")} className={`${btn} w-9 justify-center px-0`}>
        <Link2 size={15} aria-hidden="true" />
      </button>
      <LineShareButton title={designName(d.name, locale)} />
    </div>
  );
}

type TabId = "checks" | "rules" | "permits" | "money" | "nearby";

/**
 * The details, one tab at a time and closed until asked for: the design's checks, the rules, permits.
 * A "see the rule" link anywhere opens Rules.
 */
export function DetailTabs({ shown }: { shown: OkResult }) {
  // Checks opens first: it carries the count and the checks to confirm by hand. One tab is always open.
  const [tab, setTab] = useState<TabId>("checks");
  const { selectedDesign } = useFeasibility();
  const { t } = useI18n();
  const d = selectedDesign ?? shown.designs[0];
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (s.ruleRequest && s.ruleRequest !== prev.ruleRequest) setTab("rules");
      }),
    [],
  );
  const fails = d?.checks.filter((c) => c.status === "fail").length ?? 0;
  const byHand = d?.checks.filter((c) => c.status === "not-checked").length ?? 0;
  const setContextPoints = useStore((s) => s.setContextPoints);
  // The Checks tab carries a small count: red for failures, amber for checks to confirm by hand.
  const badge =
    fails > 0
      ? { n: fails, tone: "bg-overdue text-white", title: t("tabs.failing", { count: fails }) }
      : byHand > 0
        ? { n: byHand, tone: "bg-soon/25 text-foreground", title: t("tabs.byHand", { count: byHand }) }
        : null;
  const tabs: { id: TabId; label: string }[] = [
    { id: "checks", label: t("ui.tab.checks") },
    { id: "rules", label: t("ui.tab.rules") },
    { id: "permits", label: t("ui.tab.permits") },
    { id: "money", label: t("ui.tab.money") },
    { id: "nearby", label: t("ui.tab.nearby") },
  ];
  return (
    <section aria-label={t("ui.details")}>
      {/* On very narrow phones the row scrolls sideways rather than squeezing the labels. */}
      <div
        role="tablist"
        aria-label={t("ui.details")}
        onKeyDown={(e) => {
          // Arrow keys, Home and End move between tabs (one tab stop for the row).
          const i = tabs.findIndex((x) => x.id === tab);
          const next =
            e.key === "ArrowRight" ? (i + 1) % tabs.length
            : e.key === "ArrowLeft" ? (i - 1 + tabs.length) % tabs.length
            : e.key === "Home" ? 0
            : e.key === "End" ? tabs.length - 1
            : -1;
          if (next < 0) return;
          e.preventDefault();
          setTab(tabs[next].id);
          document.getElementById(`detail-tab-${tabs[next].id}`)?.focus();
        }}
        className="flex gap-1 overflow-x-auto rounded-full bg-muted p-1 [scrollbar-width:none]"
      >
        {tabs.map((t) => {
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={on ? `detail-${t.id}` : undefined}
              tabIndex={on ? 0 : -1}
              id={`detail-tab-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`relative flex-1 shrink-0 rounded-full px-1.5 py-1.5 text-xs whitespace-nowrap transition-colors ${
                on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {on && (
                <motion.span
                  layoutId="detail-tab"
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-card shadow-sm"
                  transition={{ duration: 0.2, ease: EASE }}
                />
              )}
              <span className="relative inline-flex items-center gap-1">
                {t.label}
                {t.id === "checks" && badge && (
                  <span title={badge.title} className={`grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-semibold tabular-nums ${badge.tone}`}>
                    {badge.n}
                    <span className="sr-only"> {badge.title}</span>
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          id={`detail-${tab}`}
          role="tabpanel"
          aria-labelledby={`detail-tab-${tab}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.18, ease: EASE }}
          className="mt-3 space-y-5"
        >
          {tab === "checks" && d && (
            <>
              {shown.warnings.map((w) => (
                <Notice key={w} tone="grey" title={w} />
              ))}
              <Checklist design={d} />
              <FloorTable design={d} plotAreaSqm={shown.metrics.plotAreaSqm} />
            </>
          )}
          {tab === "rules" && <RulesList result={shown} />}
          {tab === "permits" && <PermitsList />}
          {tab === "money" && <LandAndMoneyList />}
          {tab === "nearby" && <SiteContextList onShowOnMap={setContextPoints} />}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
