"use client";

import { Download } from "lucide-react";
import { useI18n } from "@/lib/i18n/useI18n";

/** Opens the browser's print dialog; the print stylesheet lays the report out on A4, ready to save as PDF. */
export function PrintButton() {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
    >
      <Download className="size-4" aria-hidden="true" /> {t("report.download")}
    </button>
  );
}
