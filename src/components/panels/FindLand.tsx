"use client";

import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LandPlot, X } from "lucide-react";
import { parseLandQuery, type LandQuery } from "@/lib/landsearch/query";
import { useLandSearch } from "@/lib/landsearch/state";
import { useStore } from "@/lib/store";
import type { LngLat } from "@/lib/types";
import { OpenLandResults } from "../landsearch/OpenLandResults";
import { EASE } from "../motion";
import { useI18n } from "@/lib/i18n/useI18n";

/** A request made this recently still opens the search when the panel mounts late (the phone sheet's plot tab). */
const REQUEST_FRESH_MS = 2000;

/** Around the current plot's size: 0.8x to 1.25x of it. */
const AROUND_LOW = 0.8;
const AROUND_HIGH = 1.25;

export function aroundArea(areaSqm: number): LandQuery {
  return { minSqm: Math.round(areaSqm * AROUND_LOW), maxSqm: Math.round(areaSqm * AROUND_HIGH), targetSqm: Math.round(areaSqm) };
}

/**
 * One size field and the open-land results under it. "1,000 sqm", "1 rai" or "400 sq wah" all work;
 * the list shows each match on the map or loads it as the plot.
 */
function FindLandPanel({ initial, initialText, near, onClose }: { initial: LandQuery | null; initialText: string; near?: LngLat; onClose: () => void }) {
  const inputId = useId();
  const [text, setText] = useState(initialText);
  const [query, setQuery] = useState<LandQuery | null>(initial);
  const [tried, setTried] = useState(false);
  const { t } = useI18n();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    setQuery(parseLandQuery(text));
  };
  const close = () => {
    useLandSearch.getState().clear();
    onClose();
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.18, ease: EASE }}
      className="space-y-2"
    >
      <form onSubmit={submit} className="flex items-center gap-2">
        <label htmlFor={inputId} className="sr-only">
          {t("find.sizeLabel")}
        </label>
        <input
          id={inputId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("find.placeholder")}
          autoFocus
          className="h-9 min-w-0 flex-1 rounded-xl border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
        />
        <button type="submit" className="h-9 shrink-0 rounded-full bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90">
          {t("find.go")}
        </button>
        <button
          type="button"
          onClick={close}
          aria-label={t("find.close")}
          className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </form>
      {tried && !query && <p className="text-xs text-[color:var(--soon)]">{t("find.tryLike")}</p>}
      {query && <OpenLandResults query={{ ...query, ...(near ? { near } : {}) }} />}
    </motion.div>
  );
}

/**
 * "Find open land" (no plot yet) or "Find other open land" (sized around the current plot, near it).
 * The button opens the search right here in the panel.
 */
export function FindLand({ plotAreaSqm, near }: { plotAreaSqm?: number; near?: LngLat }) {
  // Opens itself when asked from elsewhere (the real-city view), also if that ask came just before it mounted.
  const [open, setOpen] = useState(() => Date.now() - useStore.getState().findLandRequest < REQUEST_FRESH_MS);
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (s.findLandRequest && s.findLandRequest !== prev.findLandRequest) setOpen(true);
      }),
    [],
  );
  const around = plotAreaSqm ? aroundArea(plotAreaSqm) : null;
  const { t, sqm } = useI18n();
  return (
    <div>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={
            around
              ? "inline-flex items-center gap-1.5 text-xs font-medium text-primary underline-offset-2 hover:underline"
              : "inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm transition-colors hover:bg-muted"
          }
        >
          <LandPlot size={around ? 13 : 15} aria-hidden="true" /> {t(around ? "ui.findOpenLand" : "find.open")}
        </button>
      )}
      <AnimatePresence initial={false}>
        {open && (
          <FindLandPanel
            key="panel"
            initial={around}
            initialText={plotAreaSqm ? sqm(plotAreaSqm) : ""}
            near={near}
            onClose={() => setOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
