"use client";

import { useState } from "react";
import type { Design } from "@/lib/types";
import { ChevronIcon } from "../icons";
import { fmt } from "./ui";
import { useI18n } from "@/lib/i18n/useI18n";

/** Per-floor areas. The total row is the sum of the shown values, so the table always adds up. */
export function FloorTable({ design, plotAreaSqm }: { design: Design; plotAreaSqm: number }) {
  const [open, setOpen] = useState(false);
  const { t, sqm } = useI18n();
  const floors = [...design.floors].sort((a, b) => b.index - a.index);
  const sum = design.floors.reduce((s, f) => s + f.areaSqm, 0);
  const far = plotAreaSqm > 0 ? sum / plotAreaSqm : 0;
  return (
    <section className="rounded-2xl border bg-card">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 p-3 text-left"
      >
        <span>
          <span className="block text-sm font-semibold">{t("ui.floorAreas")}</span>
          <span className="block text-xs text-muted-foreground tabular-nums">
            {t("floors.summary", { sum: sqm(sum), plot: sqm(plotAreaSqm), far: far.toFixed(2) })}
          </span>
        </span>
        <ChevronIcon className={`shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="max-h-80 overflow-y-auto border-t">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">{t("floors.floor")}</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">{t("floors.height")}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{t("floors.area")}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {floors.map((f) => (
                <tr key={f.index}>
                  <td className="px-3 py-1.5">{f.index + 1}</td>
                  <td className="px-3 py-1.5 text-muted-foreground">
                    {t("floors.range", { from: f.baseM.toFixed(1), to: f.topM.toFixed(1) })}
                  </td>
                  <td className="px-3 py-1.5 text-right">{fmt(f.areaSqm)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 bg-card font-semibold">
              <tr className="border-t">
                <td className="px-3 py-2" colSpan={2}>
                  {t("floors.total")}
                </td>
                <td className="px-3 py-2 text-right">{fmt(sum)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {sum !== design.totalFloorAreaSqm && (
        <p className="border-t p-3 text-xs text-[color:var(--overdue)]">
          {t("floors.mismatch", { reported: sqm(design.totalFloorAreaSqm), sum: sqm(sum) })}
        </p>
      )}
    </section>
  );
}
