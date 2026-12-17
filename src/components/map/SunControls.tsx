"use client";

import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Sun } from "lucide-react";
import { MIN_SHADOW_ALTITUDE, SUN_DAYS, bangkokTime, clockLabel, sunPosition, type SunDay } from "@/lib/facade/sun";
import type { LngLat } from "@/lib/types";
import { useI18n } from "@/lib/i18n/useI18n";
import type { MessageKey } from "@/lib/i18n";

interface Props {
  /** Called with the chosen instant, or null when sun and shadows are switched off. */
  onChange: (date: Date | null) => void;
  /** Where the sun is worked out for the readout. Defaults to central Bangkok. */
  at?: LngLat;
}

const FIRST = 6 * 60;
const LAST = 18 * 60 + 30;
const STEP = 15;
const BANGKOK: LngLat = [100.5125, 13.7875];

/** The offered day closest to today's date, so the default season matches now. */
function nearestDay(now = new Date()): SunDay {
  const doy = (m: number, d: number) => m * 30.5 + d;
  const today = doy(now.getMonth(), now.getDate());
  const dist = (m: number, d: number) => {
    const x = Math.abs(doy(m, d) - today);
    return Math.min(x, 366 - x);
  };
  return SUN_DAYS.reduce((a, b) => (dist(b.month, b.day) < dist(a.month, a.day) ? b : a)).id;
}

/** "Sun" button for the map controls: pick a day and a time to see the sun and shadows. */
export function SunControls({ onChange, at = BANGKOK }: Props) {
  const reduce = useReducedMotion();
  const sliderId = useId();
  const [on, setOn] = useState(false);
  const [day, setDay] = useState<SunDay>(() => nearestDay());
  const [minutes, setMinutes] = useState(15 * 60);
  const { t } = useI18n();

  useEffect(() => {
    onChange(on ? bangkokTime(day, minutes) : null);
  }, [on, day, minutes, onChange]);

  const sun = sunPosition(bangkokTime(day, minutes), at[1], at[0]);
  const dir = t(`dir.${Math.round((((sun.azimuth % 360) + 360) % 360) / 45) % 8}` as MessageKey);
  const readout = sun.altitude < MIN_SHADOW_ALTITUDE ? t("sun.below") : t("sun.position", { alt: Math.round(sun.altitude), dir });

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOn(!on)}
        aria-pressed={on}
        aria-expanded={on}
        title={t("sun.title")}
        className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors ${
          on ? "bg-primary text-primary-foreground" : "hover:bg-muted"
        }`}
      >
        <Sun size={16} aria-hidden="true" /> <span className="max-sm:sr-only">{t("ui.sun")}</span>
      </button>
      <AnimatePresence>
        {on && (
          // Right-aligned to the button: the bar sits at the map's right edge, so a centred panel would be cut off.
          // On phones the bar is on the left, so the panel spans the screen above it and above the chat button.
          <div className="absolute right-0 bottom-full z-10 mb-2 max-sm:fixed max-sm:inset-x-4 max-sm:right-4 max-sm:bottom-[252px] max-sm:mb-0">
            <motion.div
              role="group"
              aria-label={t("sun.group")}
              className="glass w-[min(18rem,calc(100vw-2rem))] rounded-2xl border p-3 shadow-lg max-sm:w-full"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: reduce ? 0.1 : 0.18, ease: "easeOut" }}
            >
              <div role="radiogroup" aria-label={t("sun.day")} className="flex rounded-full bg-muted p-0.5 text-xs">
                {SUN_DAYS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={day === d.id}
                    onClick={() => setDay(d.id)}
                    className={`flex-1 rounded-full px-2 py-1 transition-colors ${
                      day === d.id ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t(`sun.${d.id}` as MessageKey)}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                <label htmlFor={sliderId} className="text-sm font-semibold tabular-nums">
                  {clockLabel(minutes)}
                </label>
                <span className="truncate text-xs text-muted-foreground" aria-live="polite">
                  {readout}
                </span>
              </div>
              <input
                id={sliderId}
                type="range"
                min={FIRST}
                max={LAST}
                step={STEP}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
                aria-valuetext={`${clockLabel(minutes)}, ${readout}`}
                className="mt-1.5 w-full accent-primary"
              />
              <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums" aria-hidden="true">
                <span>06:00</span>
                <span>12:00</span>
                <span>18:30</span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
