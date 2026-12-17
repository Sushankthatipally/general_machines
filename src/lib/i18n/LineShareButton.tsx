"use client";

import { lineShareUrl } from "./line";
import { useI18n } from "./useI18n";

/** "Share on LINE" for the plot link. url defaults to the current page. */
export function LineShareButton({ title, url, className = "" }: { title: string; url?: string; className?: string }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={() => window.open(lineShareUrl(t("share.lineText", { title }), url ?? window.location.href), "_blank", "noopener,noreferrer")}
      className={`inline-flex h-9 items-center gap-2 rounded-full bg-[#06C755] px-3 text-sm font-medium text-white transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-[#06C755]/50 focus-visible:outline-none ${className}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 fill-current">
        <path d="M12 3C6.48 3 2 6.62 2 11.08c0 4 3.55 7.35 8.35 7.98.33.07.77.22.88.5.1.25.07.65.03.9l-.14.86c-.04.25-.2 1 .87.54 1.07-.45 5.78-3.4 7.88-5.83C21.33 14.46 22 12.85 22 11.08 22 6.62 17.52 3 12 3Zm-3.6 10.5H6.4a.5.5 0 0 1-.5-.5V9a.5.5 0 0 1 1 0v3.5h1.5a.5.5 0 0 1 0 1Zm2-.5a.5.5 0 0 1-1 0V9a.5.5 0 0 1 1 0Zm4.8 0a.5.5 0 0 1-.9.3l-2-2.73V13a.5.5 0 0 1-1 0V9a.5.5 0 0 1 .9-.3l2 2.73V9a.5.5 0 0 1 1 0Zm3.3-2.5a.5.5 0 0 1 0 1h-1.5v1h1.5a.5.5 0 0 1 0 1h-2a.5.5 0 0 1-.5-.5V9a.5.5 0 0 1 .5-.5h2a.5.5 0 0 1 0 1h-1.5v1Z" />
      </svg>
      <span>{t("share.line")}</span>
    </button>
  );
}
