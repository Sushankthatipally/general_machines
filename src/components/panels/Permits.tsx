"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Clock, FileText, Landmark } from "lucide-react";
import { PERMITS_NOTE, permitsFor, type PermitStage, type PermitStep } from "@/lib/permits";
import { useFeasibility } from "../use-feasibility";
import { ChevronIcon, ExternalIcon } from "../icons";
import { Notice } from "./ui";
import { EASE } from "../motion";
import { useI18n } from "@/lib/i18n/useI18n";
import { designName, type MessageKey } from "@/lib/i18n";

const APPLIES: Record<PermitStep["applies"], string> = {
  yes: "bg-primary/12 text-primary",
  check: "bg-soon/15 text-[color:oklch(0.5_0.13_65)]",
  no: "bg-muted text-muted-foreground",
};

const CONFIDENCE: Record<PermitStep["confidence"], string> = {
  verified: "border-good/40 text-[color:var(--good)]",
  secondary: "border-soon/50 text-[color:oklch(0.5_0.13_65)]",
  unverified: "border-border text-muted-foreground",
};

function Step({ step }: { step: PermitStep }) {
  const [open, setOpen] = useState(false);
  const { t, locale } = useI18n();
  // Thai leads with the agency's Thai name when the record has one.
  const [agency, agencyOther] = locale === "th" && step.agencyTh ? [step.agencyTh, step.agency] : [step.agency, step.agencyTh];
  const docsId = `permit-docs-${step.id}`;
  return (
    <li className={`flex gap-3 p-3 ${step.applies === "no" ? "opacity-60" : ""}`}>
      <span
        aria-hidden="true"
        className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-muted font-heading text-xs font-bold tabular-nums text-muted-foreground"
      >
        {step.order}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium">{step.title}</p>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${APPLIES[step.applies]}`}>
            {t(`permit.applies.${step.applies}` as MessageKey)}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{step.reason}</p>
        <dl className="mt-1.5 space-y-0.5 text-xs">
          <div className="flex gap-1.5">
            <dt className="sr-only">{t("ui.agency")}</dt>
            <Landmark size={13} className="mt-px shrink-0 text-muted-foreground" aria-hidden="true" />
            <dd>
              {agency}
              {agencyOther && (
                <span lang={locale === "th" ? "en" : "th"} className="text-muted-foreground">
                  {" "}
                  ({agencyOther})
                </span>
              )}
            </dd>
          </div>
          {step.duration && (
            <div className="flex gap-1.5">
              <dt className="sr-only">{t("ui.typicalTime")}</dt>
              <Clock size={13} className="mt-px shrink-0 text-muted-foreground" aria-hidden="true" />
              <dd>{step.duration}</dd>
            </div>
          )}
        </dl>
        {step.note && <p className="mt-1 text-xs text-muted-foreground">{step.note}</p>}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
          {step.documents.length > 0 && (
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-controls={docsId}
              className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary"
            >
              <FileText size={12} aria-hidden="true" />
              {t("permit.docs", { count: step.documents.length })}
              <ChevronIcon width={12} height={12} className={`transition-transform ${open ? "rotate-90" : ""}`} />
            </button>
          )}
          {step.links.map((l) => (
            <a
              key={l.url}
              href={l.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-muted-foreground underline decoration-border underline-offset-2 hover:text-foreground"
            >
              {l.label}
              <ExternalIcon width={11} height={11} />
            </a>
          ))}
          <span
            title={t(`permit.conf.${step.confidence}Title` as MessageKey)}
            className={`inline-flex items-center rounded-full border px-1.5 py-px text-[10px] font-medium ${CONFIDENCE[step.confidence]}`}
          >
            {t(`permit.conf.${step.confidence}` as MessageKey)}
          </span>
        </div>

        <AnimatePresence initial={false}>
          {open && (
            <motion.ul
              id={docsId}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE }}
              className="mt-2 list-disc space-y-0.5 overflow-hidden pl-4 text-xs text-muted-foreground"
            >
              {step.documents.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>
    </li>
  );
}

/** The permit path for the selected design, grouped by stage in order. */
export function PermitsList() {
  const { result, input, selectedDesign } = useFeasibility();
  const steps = useMemo(
    () => (result && input ? permitsFor(result, input, selectedDesign?.id) : []),
    [result, input, selectedDesign],
  );
  const groups = useMemo(() => {
    const m = new Map<PermitStage, PermitStep[]>();
    for (const s of steps) m.set(s.stage, [...(m.get(s.stage) ?? []), s]);
    return [...m.entries()];
  }, [steps]);
  const needed = steps.filter((s) => s.applies !== "no").length;
  const { t, locale } = useI18n();
  const stageLabel = (stage: PermitStage) => t(`permit.stage.${stage}` as MessageKey);

  return (
    <div className="space-y-3">
      <Notice tone="grey" title={PERMITS_NOTE} />
      {steps.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("ui.permitsNeedPlot")}</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {t("permit.count", {
              needed,
              total: steps.length,
              design: selectedDesign
                ? locale === "th"
                  ? designName(selectedDesign.name, locale)
                  : selectedDesign.name.toLowerCase()
                : t("permit.thisDesign"),
            })}
          </p>
          {groups.map(([stage, list]) => (
            <section key={stage} aria-label={stageLabel(stage)} className="rounded-2xl border bg-card">
              <h3 className="border-b bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">{stageLabel(stage)}</h3>
              <ol className="divide-y">
                {list.map((s) => (
                  <Step key={s.id} step={s} />
                ))}
              </ol>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
