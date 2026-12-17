"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Check, Design } from "@/lib/types";
import { ChevronIcon } from "../icons";
import { EASE } from "../motion";
import { STATUS_ORDER, StatusPill, headline, isAmount, sameText } from "./ui";
import { useI18n } from "@/lib/i18n/useI18n";
import { ruleName } from "@/lib/i18n";

interface Measure {
  /** Short "actual / limit unit" text for the collapsed row. */
  compact: string;
  /** How close the design is to the limit, 0 to 1 (more than 1 means past it). */
  ratio: number;
}

const numberIn = (s: string): number | null => {
  const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

const unitIn = (s: string): string => {
  const m = s.replace(/,/g, "").match(/-?\d+(?:\.\d+)?\s*([a-zA-Z%]+)/);
  return m ? m[1] : "";
};

/**
 * Reads "9,902 sqm (FAR 5.54)" against "max 10,728 sqm" as 9,902 / 10,728 sqm and 92%.
 * Only when both sides are plain amounts in the same unit, and only for rows that pass or fail;
 * formulas ("2 x ..."), rates ("1 per unit") and rows still to check show their text instead.
 * A minimum ("at least 495 sqm", or a passing value above its limit) fills as the design nears it.
 */
function measure(c: Check): Measure | null {
  if (c.status !== "pass" && c.status !== "fail") return null;
  const actual = numberIn(c.actual);
  const limit = numberIn(c.limit);
  if (actual === null || limit === null || limit <= 0) return null;
  const unit = unitIn(c.limit);
  if (!unit || unit !== unitIn(c.actual)) return null;
  const isMin = /at least|min/i.test(c.limit) || (c.status === "pass" && actual > limit);
  const show = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 1 : 0 });
  return {
    compact: `${show(actual)} / ${show(limit)} ${unit}`,
    ratio: isMin ? (actual > 0 ? limit / actual : 1) : actual / limit,
  };
}

function CheckRow({ c }: { c: Check }) {
  const [open, setOpen] = useState(false);
  const { t, locale } = useI18n();
  // The check's label is English; in Thai the rule's Thai name says the same.
  const label = locale === "th" ? ruleName(c.ruleId, locale) : c.label;
  const m = measure(c);
  const short = headline(c.actual);
  const ignored = c.status === "ignored";
  const detailId = `check-${c.ruleId}-${c.label}`.replace(/\W+/g, "-");
  const barTone = c.status === "fail" || (m && m.ratio > 1) ? "bg-[color:var(--overdue)]" : c.binding ? "bg-primary" : "bg-[color:var(--good)]";
  return (
    <li className={`${c.binding ? "bg-primary/5" : ""} ${ignored ? "opacity-60" : ""}`}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={detailId}
        className="flex w-full flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-2.5 text-left"
      >
        <span className={`line-clamp-2 min-w-0 flex-1 text-sm max-sm:basis-full ${ignored ? "line-through" : ""}`}>
          {label}
          {c.binding && (
            <span className="ml-1.5 rounded-full bg-primary/12 px-1.5 py-px align-middle text-[10px] font-semibold text-primary">{t("ui.binding")}</span>
          )}
        </span>
        <span
          className={`flex min-w-0 shrink-0 items-center justify-end gap-2 max-sm:w-full max-sm:justify-start ${m || isAmount(short) ? "" : "max-w-[50%] max-sm:max-w-none"}`}
        >
          <span
            className={`font-heading text-sm font-bold tabular-nums max-sm:flex-1 ${m || isAmount(short) ? "whitespace-nowrap" : "line-clamp-2 text-right break-words max-sm:text-left"}`}
            title={c.actual}
          >
            {m ? (locale === "th" ? m.compact.replace(/ sqm$/, " ตร.ม.").replace(/ m$/, " ม.").replace(/ spaces$/, " คัน") : m.compact) : short}
          </span>
          <StatusPill status={c.status} />
          <ChevronIcon width={14} height={14} className={`shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
        </span>
        {m && (
          <span className="h-1 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <span className={`block h-full rounded-full ${barTone}`} style={{ width: `${Math.min(100, Math.round(m.ratio * 100))}%` }} />
          </span>
        )}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={detailId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE }}
            className="overflow-hidden"
          >
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 px-3 pb-3 text-xs">
              <dt className="text-muted-foreground">{t("checks.design")}</dt>
              <dd>{c.actual}</dd>
              {c.limit && (
                <>
                  <dt className="text-muted-foreground">{t("checks.rule")}</dt>
                  <dd>{c.limit}</dd>
                </>
              )}
              {m && (
                <>
                  <dt className="text-muted-foreground">{t("checks.used")}</dt>
                  <dd className="tabular-nums">{t("checks.usedOf", { pct: Math.round(m.ratio * 100) })}</dd>
                </>
              )}
              {c.note && !sameText(c.note, c.actual) && !sameText(c.note, c.limit) && (
                <dd className="col-span-2 pt-1 text-muted-foreground">{c.note}</dd>
              )}
            </dl>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

/**
 * The selected design's checks in two groups: those the tool can decide (pass or fail, failures first)
 * and those to confirm by hand. Switched-off rules come last. Each heading counts its own rows.
 */
export function Checklist({ design }: { design: Design }) {
  const byStatus = (c: Check) => STATUS_ORDER[c.status];
  const { t } = useI18n();
  const decided = design.checks.filter((c) => c.status === "pass" || c.status === "fail").sort((a, b) => byStatus(a) - byStatus(b));
  const byHand = design.checks.filter((c) => c.status === "not-checked");
  const ignored = design.checks.filter((c) => c.status === "ignored");
  const groups = [
    { key: "decided", title: t("checks.decided"), items: decided },
    { key: "hand", title: t("checks.hand"), items: byHand },
    { key: "ignored", title: t("checks.off"), items: ignored },
  ].filter((g) => g.items.length > 0);
  if (groups.length === 0) return <p className="text-sm text-muted-foreground">{t("ui.noChecks")}</p>;
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`checks-${g.key}-h`}>
          <h3 id={`checks-${g.key}-h`} className="mb-1.5 text-xs font-medium text-muted-foreground">
            {g.title} ({g.items.length})
          </h3>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
            {g.items.map((c) => (
              <CheckRow key={`${c.ruleId}-${c.label}`} c={c} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
