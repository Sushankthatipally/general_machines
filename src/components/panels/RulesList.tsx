"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpToLine, Car, ClipboardCheck, Frame, LandPlot, Layers, Trees, type LucideIcon } from "lucide-react";
import { useStore } from "@/lib/store";
import type { RuleRecord, RuleResult, RuleSource } from "@/lib/types";
import { useFeasibility, type OkResult } from "../use-feasibility";
import { ChevronIcon, ExternalIcon } from "../icons";
import { EASE } from "../motion";
import { ConfidenceBadge, STATUS_ORDER, StatusPill, headline, isAmount, sameText } from "./ui";
import { useI18n } from "@/lib/i18n/useI18n";
import { ruleName, type MessageKey } from "@/lib/i18n";

/** One icon per kind of rule, so a long list can be scanned by shape. */
const CATEGORY: { icon: LucideIcon; label: MessageKey; ids: string[] }[] = [
  { icon: ArrowUpToLine, label: "rules.cat.height", ids: ["road-height", "high-rise-definition", "high-rise-frontage"] },
  { icon: Frame, label: "rules.cat.setbacks", ids: ["front-setback", "side-setback", "clear-space", "corner-plot", "high-rise-clearance"] },
  {
    icon: Trees,
    label: "rules.cat.openSpace",
    ids: ["osr", "permeable", "open-space-land", "open-space-floor", "open-space-land-office", "open-space-floor-office"],
  },
  { icon: Layers, label: "rules.cat.floorArea", ids: ["far", "office-floor-area", "commerce-floor-area"] },
  { icon: Car, label: "rules.cat.parking", ids: ["parking", "parking-large", "parking-office", "hotel-parking"] },
  { icon: ClipboardCheck, label: "rules.cat.approvals", ids: ["eia", "road-link", "hotel-eia", "serviced-licence"] },
  { icon: LandPlot, label: "rules.cat.landUse", ids: ["land-use", "office-station", "hotel-rooms"] },
];

function categoryOf(id: string) {
  return CATEGORY.find((c) => c.ids.includes(id)) ?? { icon: ClipboardCheck, label: "rules.cat.rule" as MessageKey };
}

/** "Ministerial Regulation 55 (2000)" + "clause 41" -> "MR55 cl. 41". The full citation stays in the tooltip. */
export function shortSource(source: RuleSource): string {
  const abbr = (t: string) =>
    t
      .replace(/Bangkok City Plan 2556[^;]*/g, "City Plan")
      .replace(/Ministerial Regulation (\d+)[^;]*/g, "MR$1")
      .replace(/Bangkok Building Control Ordinance[^;]*/g, "BKK ord.")
      .replace(/\bBangkok\b/g, "BKK")
      .replace(/\bclauses?\b/g, "cl.")
      .replace(/\bparagraph\b/g, "para.")
      .replace(/\s+/g, " ")
      .trim();
  const clause = abbr(source.clause);
  // When the clause already names its documents ("MR55 clause 41; Bangkok clause 50"), it says it all.
  const label = /MR\d+|BKK|City Plan/.test(clause) ? clause : `${abbr(source.document)} ${clause}`;
  return label.length > 34 ? `${label.slice(0, 32).trimEnd()}...` : label;
}

/** How long a "show this rule" request still counts for a list that mounts after it. */
const REQUEST_FRESH_MS = 2000;

function RuleRow({ record, res, designLimit }: { record: RuleRecord; res?: RuleResult; designLimit?: string }) {
  // Asked for just now (the phone sheet mounts the list after the request), so start open.
  const [askedOnMount] = useState(() => {
    const r = useStore.getState().ruleRequest;
    return r?.id === record.id && Date.now() - r.at < REQUEST_FRESH_MS;
  });
  const [open, setOpen] = useState(askedOnMount);
  const rowRef = useRef<HTMLLIElement>(null);
  // Opened and scrolled into view when another panel asks to show this rule.
  useEffect(() => {
    const reveal = () => setTimeout(() => rowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    if (askedOnMount) reveal();
    return useStore.subscribe((s, prev) => {
      if (s.ruleRequest?.id !== record.id || s.ruleRequest === prev.ruleRequest) return;
      setOpen(true);
      reveal();
    });
  }, [record.id, askedOnMount]);
  const disabled = useStore((s) => s.disabledRules.includes(record.id));
  const { t, locale } = useI18n();
  const name = ruleName(record.id, locale);
  const otherName = locale === "th" ? record.nameEn : record.nameTh;
  const toggleRule = useStore((s) => s.toggleRule);
  const status = disabled ? "ignored" : (res?.status ?? "info");
  const ignored = status === "ignored";
  const cat = categoryOf(record.id);
  const Icon = cat.icon;
  const value = res?.valueText ?? record.valueText;
  const detailId = `rule-detail-${record.id}`;
  // The expanded view says each thing once: what the rule does, then the rule's own value and the
  // plot-specific detail only when they add something new.
  // A rule stated as a share ("30% of the largest floor") shows the selected design's limit in sqm instead.
  const own = headline(value);
  const share = /^\d+% of/.test(value) && designLimit && isAmount(headline(designLimit));
  const short = share ? headline(designLimit) : own;
  const amount = isAmount(short);
  // The engine says when a switched-off rule changes nothing here (e.g. the 6 m high-rise ring is wider).
  const ignoreNote = disabled && res?.detail?.startsWith("Switched off") ? res.detail : null;
  const noEffectShort = !ignoreNote
    ? null
    : /no effect here/i.test(ignoreNote)
      ? t("rules.noEffect")
      : (ignoreNote.match(/no effect on the [a-z-]+ envelope/i)?.[0].replace(/^no/, "No") ?? null);
  const extras = [
    !sameText(short, value) ? t("rules.thisPlot", { value }) : null,
    !sameText(record.valueText, value) ? t("rules.rule", { value: record.valueText }) : null,
    res?.detail && !ignoreNote && !sameText(res.detail, record.whatItDoes) && !sameText(res.detail, value) ? res.detail : null,
  ].filter((x): x is string => !!x);

  return (
    <li ref={rowRef} id={`rule-${record.id}`} className={`scroll-mt-4 ${ignored ? "opacity-60" : ""}`}>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={detailId}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1 text-left"
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground" title={t(cat.label)} aria-hidden="true">
            <Icon size={15} />
          </span>
          <span className="min-w-0 flex-1 max-sm:basis-[calc(100%-2.5rem)]">
            <span className={`line-clamp-2 text-sm font-medium ${ignored ? "line-through" : ""}`}>{name}</span>
            {noEffectShort && <span className="block text-xs text-muted-foreground">{noEffectShort}</span>}
          </span>
          <span
            className={`flex min-w-0 shrink-0 items-center justify-end gap-2 max-sm:w-full max-sm:justify-start max-sm:pl-9.5 ${amount ? "" : "max-w-[50%] max-sm:max-w-none"}`}
          >
            <span
              className={`font-heading text-sm font-bold tabular-nums max-sm:flex-1 ${amount ? "whitespace-nowrap" : "line-clamp-2 text-right break-words max-sm:text-left"}`}
              title={value}
            >
              {short}
            </span>
            <StatusPill status={status} />
            <ChevronIcon width={14} height={14} className={`shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
          </span>
        </button>
        {record.toggleable && (
          <button
            type="button"
            role="switch"
            aria-checked={!disabled}
            aria-label={t("rules.apply", { rule: name })}
            onClick={() => toggleRule(record.id)}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${disabled ? "bg-input" : "bg-primary"}`}
          >
            <span
              className={`absolute top-0.5 left-0 size-4 rounded-full bg-white shadow transition-transform ${disabled ? "translate-x-0.5" : "translate-x-4"}`}
            />
          </button>
        )}
      </div>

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
            <div className="space-y-1.5 pr-3 pb-3 pl-12.5 text-xs">
              <p className="text-sm text-foreground">{record.whatItDoes}</p>
              {extras.map((x) => (
                <p key={x} className="text-muted-foreground">
                  {x}
                </p>
              ))}
              <p lang={locale === "th" ? "en" : "th"} className="text-muted-foreground">
                {otherName}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span title={`${record.source.document}, ${record.source.clause}`} className="text-muted-foreground">
                  {record.source.url ? (
                    <a
                      href={record.source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 underline decoration-border underline-offset-2 hover:text-foreground"
                    >
                      {shortSource(record.source)}
                      <ExternalIcon width={11} height={11} />
                    </a>
                  ) : (
                    shortSource(record.source)
                  )}
                </span>
                <ConfidenceBadge confidence={record.confidence} />
                {disabled && !ignoreNote && <span className="text-muted-foreground">{t("ui.ignoredByYou")}</span>}
              </div>
              {ignoreNote && <p className="mt-2 rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">{ignoreNote}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

interface GroupProps {
  title: string;
  records: RuleRecord[];
  byId: Map<string, RuleResult>;
  limits: Map<string, string>;
}

function Group({ title, records, byId, limits }: GroupProps) {
  const disabled = useStore((s) => s.disabledRules);
  if (records.length === 0) return null;
  const statusOf = (r: RuleRecord) => (disabled.includes(r.id) ? "ignored" : (byId.get(r.id)?.status ?? "info"));
  const sorted = [...records].sort((a, b) => STATUS_ORDER[statusOf(a)] - STATUS_ORDER[statusOf(b)]);
  return (
    <>
      <h3 className="border-t bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground first:border-t-0">
        {title} ({records.length})
      </h3>
      <ul className="divide-y">
        {sorted.map((r) => (
          <RuleRow key={r.id} record={r} res={byId.get(r.id)} designLimit={limits.get(r.id)} />
        ))}
      </ul>
    </>
  );
}

export function RulesList({ result }: { result: OkResult }) {
  const [open, setOpen] = useState(true);
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (s.ruleRequest && s.ruleRequest !== prev.ruleRequest) setOpen(true);
      }),
    [],
  );
  const buildingType = useStore((s) => s.buildingType);
  const { selectedDesign } = useFeasibility();
  const { t } = useI18n();
  const byId = new Map(result.rules.map((r) => [r.ruleId, r]));
  const limits = new Map((selectedDesign?.checks ?? []).map((c) => [c.ruleId as string, c.limit]));
  const records = result.ruleRecords.filter((r) => r.appliesTo.includes(buildingType));
  const shape = records.filter((r) => r.kind === "envelope");
  const checks = records.filter((r) => r.kind === "check");
  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 p-3 text-left">
        <span>
          <span className="block text-sm font-semibold">{t("ui.rulesForPlot")}</span>
          <span className="block text-xs text-muted-foreground">{t("rules.lead")}</span>
        </span>
        <ChevronIcon className={`shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="border-t">
          <Group title={t("rules.shape")} records={shape} byId={byId} limits={limits} />
          <Group title={t("rules.checked")} records={checks} byId={byId} limits={limits} />
        </div>
      )}
    </section>
  );
}
