"use client";

import { FileText } from "lucide-react";
import { encodeInput } from "@/lib/share";
import { useI18n } from "@/lib/i18n/useI18n";
import type { DesignId, PlotInput } from "@/lib/types";

interface Props {
  input?: PlotInput;
  designId: DesignId;
  className?: string;
}

/** Opens the printable client report for this plot and design in a new tab. */
export function ReportButton({ input, designId, className }: Props) {
  const { t, locale } = useI18n();
  if (!input || input.ring.length < 3) return null;
  const href = `/report?p=${encodeInput(input)}&d=${designId}${locale === "th" ? "&lang=th" : ""}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className={
        className ??
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
      }
    >
      <FileText className="size-4" aria-hidden="true" /> {t("ui.clientReport")}
    </a>
  );
}
