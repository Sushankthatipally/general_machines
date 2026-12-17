"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { BedDouble, Briefcase, Building2, Check, ChevronDown, KeyRound, Store, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { suggestUses, type UseSuggestion } from "@/lib/suggest";
import type { BuildingTypeId, PlotInput } from "@/lib/types";
import { useFeasibility } from "../use-feasibility";
import { MOBILE_QUERY, useMedia } from "../use-media";
import { EASE } from "../motion";
import { StatusPill, fmt } from "./ui";
import { useI18n, type I18n } from "@/lib/i18n/useI18n";
import { getLocale, translate, type Locale } from "@/lib/i18n";

interface TypeOption {
  id: BuildingTypeId;
  label: string;
  th: string;
  icon: LucideIcon;
}

/** Fixed order: homes first, then the commercial types. */
const OPTIONS: TypeOption[] = [
  { id: "condo", label: "Condo", th: "อาคารชุด", icon: Building2 },
  { id: "serviced-apartment", label: "Serviced apartment", th: "อาคารอยู่อาศัยรวม", icon: KeyRound },
  { id: "mixed-use", label: "Mixed-use", th: "ร้านค้าและอาคารชุด", icon: Store },
  { id: "hotel", label: "Hotel", th: "โรงแรม", icon: BedDouble },
  { id: "office", label: "Office", th: "อาคารสำนักงาน", icon: Briefcase },
];

/** Waits this long after the plot stops changing before running the engine once per type. */
const SETTLE_MS = 400;

/**
 * The engine's result for every type on this plot. Five engine runs, so it waits until the plot
 * has settled and never runs while a corner is dragged; switching type reuses it.
 */
/** Results already worked out, by plot content (the building type does not matter: every type is run). */
const typeResultsCache = new Map<string, UseSuggestion[] | null>();
const CACHE_MAX = 20;

/** Runs when the browser is idle (or after a short wait where it has no idle callback). */
function whenIdle(fn: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const t = setTimeout(fn, 50);
  return () => clearTimeout(t);
}

function useTypeResults(): UseSuggestion[] | null {
  const { input } = useFeasibility();
  // Keyed by content, not identity: switching type or design gives a new input object with the same plot,
  // which must not run the engine five more times.
  const key = input
    ? JSON.stringify({ ring: input.ring, roads: input.roads, disabledRules: input.disabledRules, assumptions: input.assumptions })
    : null;
  const [done, setDone] = useState<{ key: string; list: UseSuggestion[] | null } | null>(null);
  useEffect(() => {
    if (!key || typeResultsCache.has(key)) return;
    let cancelled = false;
    let cancelIdle = () => {};
    // Waits for the plot to settle, then runs in idle time so it never blocks a click or a drag.
    const t = setTimeout(() => {
      cancelIdle = whenIdle(() => {
        if (cancelled) return;
        let list: UseSuggestion[] | null = null;
        try {
          // The key holds exactly the plot, roads, rules and assumptions the engine needs.
          list = suggestUses({ ...(JSON.parse(key) as Omit<PlotInput, "buildingType">), buildingType: "condo" });
        } catch (err) {
          console.error("Type results failed", err);
        }
        if (typeResultsCache.size >= CACHE_MAX) typeResultsCache.delete(typeResultsCache.keys().next().value as string);
        typeResultsCache.set(key, list);
        setDone({ key, list });
      });
    }, SETTLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(t);
      cancelIdle();
    };
  }, [key]);
  if (!key) return null;
  if (typeResultsCache.has(key)) return typeResultsCache.get(key) ?? null;
  return done?.key === key ? done.list : null;
}

/** How close (share of floor area) the current type must be to the top one to stay the best fit. */
const KEEP_CURRENT_WITHIN = 0.03;

/** The best fit: the passing type with the most floor area, or the current type when it is within 3% of it. */
export function bestFit(list: UseSuggestion[] | null, current: BuildingTypeId): UseSuggestion | null {
  const passing = (list ?? []).filter((s) => s.passes);
  if (passing.length === 0) return null;
  const top = passing.reduce((a, b) => (b.floorAreaSqm > a.floorAreaSqm ? b : a));
  const mine = passing.find((s) => s.buildingType === current);
  return mine && mine.floorAreaSqm >= top.floorAreaSqm * (1 - KEEP_CURRENT_WITHIN) ? mine : top;
}

/**
 * Runs once for the whole app (the picker is not always mounted on phones): shares every type's
 * result through the store, and gives a new plot the best-fit type unless the user chose one.
 */
export function TypeAdvisor() {
  const list = useTypeResults();
  const setTypeResults = useStore((s) => s.setTypeResults);
  useEffect(() => {
    setTypeResults(list);
    const s = useStore.getState();
    if (!list || !s.autoTypePending) return;
    s.settleAutoType();
    if (s.typeChosenByUser) return;
    const best = bestFit(list, s.buildingType);
    if (!best || best.buildingType === s.buildingType) return;
    s.setBuildingType(best.buildingType);
    const locale = getLocale();
    const opt = OPTIONS.find((o) => o.id === best.buildingType);
    const label = (opt && nameOf(opt, locale)) ?? best.label;
    toast.success(translate(locale, "picker.setTo", { type: label }), { description: translate(locale, "picker.changeAny") });
  }, [list, setTypeResults]);
  return null;
}

/** The type's name in the language: Thai leads in Thai mode. */
const nameOf = (o: TypeOption, locale: Locale) => (locale === "th" ? o.th : o.label);
/** The other language's name, shown small under it. */
const otherName = (o: TypeOption, locale: Locale) => (locale === "th" ? o.label : o.th);

/** "16 floors, 212 units", "5 floors, 50 rooms" or "4 floors, 1,999 sqm". */
function resultLine(s: UseSuggestion | undefined, i: I18n): string | null {
  if (!s || !s.floors) return null;
  const size =
    s.count && s.countLabel ? i.t(s.countLabel === "rooms" ? "design.rooms" : "design.units", { count: fmt(s.count) }) : i.sqm(s.floorAreaSqm);
  return i.locale === "th" ? `${s.floors} ชั้น ${size}` : `${s.floors} floors, ${size}`;
}

/** "Best fit for this plot: Condo, 16 floors, 212 units", with "Use this" when it is not the current type. */
function BestFitLine({ best, current, onUse }: { best: UseSuggestion; current: BuildingTypeId; onUse: () => void }) {
  const i = useI18n();
  const opt = OPTIONS.find((o) => o.id === best.buildingType);
  const label = (opt && nameOf(opt, i.locale)) ?? best.label;
  const line = resultLine(best, i);
  if (best.buildingType === current) {
    return (
      <p className="mt-2 flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
        <Check size={13} aria-hidden="true" className="text-[color:var(--good)]" /> {i.t("ui.bestFitNote")}
      </p>
    );
  }
  return (
    <p className="mt-2 flex items-center gap-2 px-1 text-xs text-muted-foreground">
      <span className="min-w-0 flex-1">
        {i.t("picker.bestFitFor")} <span className="font-medium text-foreground">{label}</span>
        {line ? `, ${line}` : ""}
      </span>
      <button type="button" onClick={onUse} className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary transition-colors hover:bg-primary/15">
        {i.t("picker.useThis")}
      </button>
    </p>
  );
}

function reasonOf(s: UseSuggestion): string {
  return s.reason.startsWith(`${s.label}: `) ? s.reason.slice(s.label.length + 2) : s.reason;
}

function IconTile({ icon: Icon, size = "md" }: { icon: LucideIcon; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-xl bg-primary/10 text-primary ${size === "lg" ? "size-11" : "size-10"}`}
    >
      <Icon size={size === "lg" ? 20 : 18} strokeWidth={1.9} />
    </span>
  );
}

/** Building type as a dropdown: each type shows what it would give on this plot. A bottom sheet on phones. */
export function TypePicker() {
  const buildingType = useStore((s) => s.buildingType);
  const setBuildingType = useStore((s) => s.chooseBuildingType);
  const typeList = useStore((s) => s.typeResults);
  const results = useMemo(() => (typeList ? new Map(typeList.map((x) => [x.buildingType, x])) : null), [typeList]);
  const best = bestFit(typeList, buildingType);
  const mobile = useMedia(MOBILE_QUERY);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ key: "", at: 0 });
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (i: number) => `${baseId}-opt-${i}`;
  const i18n = useI18n();
  const { t, locale } = i18n;

  const current = OPTIONS.find((o) => o.id === buildingType) ?? OPTIONS[0];
  const currentLine = resultLine(results?.get(current.id), i18n) ?? otherName(current, locale);

  const openMenu = () => {
    setActive(Math.max(0, OPTIONS.findIndex((o) => o.id === buildingType)));
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };
  const choose = (i: number) => {
    setBuildingType(OPTIONS[i].id);
    close();
  };

  // The list takes focus when it opens, so the arrow keys work straight away.
  useEffect(() => {
    if (open) listRef.current?.focus({ preventScroll: true });
  }, [open]);

  // A press anywhere outside closes it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (listRef.current?.closest("[data-type-menu]")?.contains(t) || triggerRef.current?.contains(t)) return;
      close(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const onTriggerKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      openMenu();
    }
  };

  const onListKey = (e: React.KeyboardEvent) => {
    const last = OPTIONS.length - 1;
    const go = (i: number) => {
      e.preventDefault();
      setActive(i);
      document.getElementById(optionId(i))?.scrollIntoView({ block: "nearest" });
    };
    if (e.key === "ArrowDown") return go(Math.min(last, active + 1));
    if (e.key === "ArrowUp") return go(Math.max(0, active - 1));
    if (e.key === "Home") return go(0);
    if (e.key === "End") return go(last);
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      return choose(active);
    }
    if (e.key === "Escape") {
      e.preventDefault();
      return close();
    }
    if (e.key === "Tab") return close(false);
    // Type-ahead: a letter jumps to the next type starting with it.
    if (e.key.length === 1 && /\S/.test(e.key)) {
      const now = e.timeStamp;
      const key = now - typed.current.at < 600 ? typed.current.key + e.key.toLowerCase() : e.key.toLowerCase();
      typed.current = { key, at: now };
      const order = [...OPTIONS.keys()].map((k) => (active + (key.length > 1 ? 0 : 1) + k) % OPTIONS.length);
      const hit = order.find((i) => nameOf(OPTIONS[i], locale).toLowerCase().startsWith(key));
      if (hit !== undefined) go(hit);
    }
  };

  const list = (
    <ul
      ref={listRef}
      id={listId}
      role="listbox"
      tabIndex={-1}
      aria-label={t("ui.buildingType")}
      aria-activedescendant={optionId(active)}
      onKeyDown={onListKey}
      className="space-y-0.5 outline-none"
    >
      {OPTIONS.map((o, i) => {
        const s = results?.get(o.id);
        const selected = o.id === buildingType;
        const line = resultLine(s, i18n);
        return (
          <li
            key={o.id}
            id={optionId(i)}
            role="option"
            aria-selected={selected}
            onPointerMove={() => setActive(i)}
            onClick={() => choose(i)}
            className={`flex cursor-pointer items-start gap-3 rounded-xl px-2.5 transition-colors ${mobile ? "py-3" : "py-2"} ${
              i === active ? "bg-muted" : ""
            }`}
          >
            <IconTile icon={o.icon} size={mobile ? "lg" : "md"} />
            <span className="min-w-0 flex-1">
              <span className={`flex items-center gap-1.5 text-sm ${selected ? "font-semibold" : "font-medium"}`}>
                <span className="truncate">{nameOf(o, locale)}</span>
                {selected && <Check size={15} strokeWidth={2.4} aria-hidden="true" className="shrink-0 text-primary" />}
                {best?.buildingType === o.id && (
                  <span className="shrink-0 rounded-full bg-primary/12 px-1.5 py-px text-[10px] font-semibold text-primary">{t("ui.bestFit")}</span>
                )}
              </span>
              <span lang={locale === "th" ? "en" : "th"} className="block truncate text-[11px] leading-4 text-muted-foreground">
                {otherName(o, locale)}
              </span>
              {line && <span className="block text-xs text-muted-foreground tabular-nums">{line}</span>}
              {s && !s.passes && <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{reasonOf(s)}</span>}
            </span>
            {s && (
              <span className="shrink-0 self-center">
                <StatusPill status={s.passes ? "pass" : "fail"} label={t(s.passes ? "ui.fits" : "picker.blocked")} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={t("picker.trigger", { type: nameOf(current, locale), line: currentLine })}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onTriggerKey}
        className={`flex w-full items-center gap-3 rounded-2xl border bg-card p-2.5 text-left transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
          open ? "border-primary/50" : ""
        }`}
      >
        <IconTile icon={current.icon} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{nameOf(current, locale)}</span>
          <span className="block truncate text-xs text-muted-foreground tabular-nums">{currentLine}</span>
        </span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={`mr-1 shrink-0 text-muted-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {best && <BestFitLine best={best} current={buildingType} onUse={() => setBuildingType(best.buildingType)} />}

      {mobile ? (
        typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div className="fixed inset-0 z-[70]" data-type-menu>
                <motion.div
                  className="absolute inset-0 bg-black/40"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => close()}
                />
                <motion.div
                  className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl border-t bg-card p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 24 }}
                  transition={{ duration: 0.22, ease: EASE }}
                >
                  <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted-foreground/30" aria-hidden="true" />
                  <p className="mb-1 px-2.5 text-sm font-semibold">{t("ui.buildingType")}</p>
                  {list}
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )
      ) : (
        <AnimatePresence>
          {open && (
            <motion.div
              data-type-menu
              className="absolute inset-x-0 top-full z-30 mt-2 rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-xl shadow-black/10"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: EASE }}
            >
              {list}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}
