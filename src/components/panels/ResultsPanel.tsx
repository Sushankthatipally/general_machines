"use client";

import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { LandPlot } from "lucide-react";
import { useStore } from "@/lib/store";
import { useFeasibility, type OkResult } from "../use-feasibility";
import { loadSample } from "../map/MapOverlay";
import { CubeIcon, PenIcon, SparkIcon } from "../icons";
import { Notice } from "./ui";
import { rise } from "../motion";
import { Actions, AnswerCard, DesignPicker, DetailTabs } from "./AnswerPanel";
import { useI18n } from "@/lib/i18n/useI18n";

function EmptyState() {
  const setMode = useStore((s) => s.setMode);
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-start gap-3 rounded-3xl border bg-card p-5 shadow-xl shadow-black/5">
      <span className="grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
        <CubeIcon width={22} height={22} />
      </span>
      <div>
        <p className="font-heading text-xl font-extrabold tracking-tight">{t("ui.drawYourPlot")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("results.emptyLead")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode("drawing")}
          className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <PenIcon /> {t("ui.drawYourPlot")}
        </button>
        <button type="button" onClick={loadSample} className="inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm transition-colors hover:bg-muted">
          <SparkIcon /> {t("results.trySample")}
        </button>
        {/* The third way in: opens the size search in the plot step on the left. */}
        <button
          type="button"
          onClick={() => useStore.getState().requestFindLand()}
          className="inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm transition-colors hover:bg-muted"
        >
          <LandPlot size={15} aria-hidden="true" /> {t("find.open")}
        </button>
      </div>
    </div>
  );
}

function StateNotices({ shown }: { shown: OkResult | null }) {
  const { result } = useFeasibility();
  const { t } = useI18n();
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
        <Notice tone="red" title={t("results.crossesRoad", { road: c.name })}>
          {frontage && !alreadyFrontage && (
            <button
              type="button"
              onClick={() => toggleRoadEdge(frontage.edgeIndex, frontage)}
              className="font-medium text-foreground underline underline-offset-2"
            >
              {t("results.useFrontage", { road: c.name })}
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
        <Notice tone="red" title={t("results.water")}>
          {t("results.waterBody")}
        </Notice>
      ),
    });
  }
  if (result && !result.ok) {
    items.push({
      key: "invalid",
      node: (
        <Notice tone="red" title={result.error.message}>
          {t("results.invalidBody")}
        </Notice>
      ),
    });
  }
  if (roads.length === 0) {
    items.push({
      key: "no-road",
      node: (
        <Notice tone="amber" title={t("results.pickRoad")}>
          {t("results.pickRoadBody")}
        </Notice>
      ),
    });
  } else if (missingWidth) {
    items.push({
      key: "no-width",
      node: (
        <Notice tone="amber" title={t("results.enterWidth")}>
          {t("results.enterWidthBody")}
        </Notice>
      ),
    });
  }
  if (disabled.length > 0) {
    items.push({
      key: "ignored",
      node: (
        <Notice tone="amber" title={t("results.ignored", { count: disabled.length })}>
          <button
            type="button"
            onClick={() => {
              enableAllRules();
              toast.success(t("results.rulesBack"));
            }}
            className="font-medium text-foreground underline underline-offset-2"
          >
            {t("results.allRulesOn")}
          </button>
        </Notice>
      ),
    });
  }
  if (noBuildable) {
    items.push({
      key: "no-area",
      node: (
        <Notice tone="red" title={t("results.noArea")}>
          {t("results.noAreaBody")}
        </Notice>
      ),
    });
  }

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

/**
 * The answer first: one card with the floor area, the designs, actions, then the details in tabs.
 * Notices appear above only when something needs fixing.
 */
export function DesignsTab() {
  const { result, lastGood } = useFeasibility();
  const { t } = useI18n();
  const hasPlot = useStore((s) => s.ring.length >= 3);
  const shown = result?.ok ? result : lastGood;
  const siteBlocked = useStore((s) => s.site.roadsCrossing.length > 0 || s.site.water);
  // A shape the engine rejects, or a site that is not a real plot (road or water inside), dims the answer.
  const invalid = (!!result && !result.ok) || siteBlocked;

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!hasPlot ? (
        <motion.div key="empty" {...rise}>
          <EmptyState />
        </motion.div>
      ) : (
        <motion.div key="results" className="space-y-4" {...rise}>
          <StateNotices shown={shown} />
          {shown && (
            <section
              aria-label={t("results.concepts")}
              className={`space-y-4 transition-opacity ${invalid ? "pointer-events-none opacity-45" : ""}`}
              inert={invalid}
            >
              <AnswerCard shown={shown} />
              <DesignPicker shown={shown} />
              <Actions shown={shown} />
              <DetailTabs shown={shown} />
            </section>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ResultsPanel() {
  return (
    // Bottom padding keeps the last rows clear of the floating chat button.
    <aside className="w-full shrink-0 overflow-y-auto border-t bg-background/80 p-5 pb-24 min-[1280px]:w-[400px] min-[1280px]:border-t-0 min-[1280px]:border-l">
      <DesignsTab />
    </aside>
  );
}
