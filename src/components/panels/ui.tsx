import type { CheckStatus, Confidence, RuleStatus } from "@/lib/types";
import { AlertIcon, CheckIcon, InfoIcon, MinusIcon, XIcon } from "../icons";

export const fmt = (n: number, digits = 0) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

type AnyStatus = RuleStatus | CheckStatus;

const STATUS: Record<AnyStatus, { label: string; cls: string; Icon: typeof CheckIcon }> = {
  pass: { label: "Pass", cls: "bg-good/12 text-[color:var(--good)]", Icon: CheckIcon },
  fail: { label: "Fail", cls: "bg-overdue/12 text-[color:var(--overdue)]", Icon: XIcon },
  ignored: { label: "Ignored by you", cls: "bg-muted text-muted-foreground", Icon: MinusIcon },
  "needs-input": { label: "Needs input", cls: "bg-soon/15 text-[color:oklch(0.5_0.13_65)]", Icon: AlertIcon },
  "not-checked": { label: "Not checked", cls: "bg-muted text-muted-foreground", Icon: InfoIcon },
  info: { label: "Applies", cls: "bg-primary/10 text-primary", Icon: InfoIcon },
};

/** Status shown with an icon and a word, never colour alone. */
export function StatusPill({ status }: { status: AnyStatus }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}>
      <s.Icon width={12} height={12} strokeWidth={2.6} />
      {s.label}
    </span>
  );
}

const CONF: Record<Confidence, { label: string; cls: string; title: string }> = {
  verified: { label: "Verified", cls: "border-good/40 text-[color:var(--good)]", title: "Checked against the law or Gazette text" },
  secondary: { label: "Secondary source", cls: "border-soon/50 text-[color:oklch(0.5_0.13_65)]", title: "From a secondary source, not yet checked against the law text" },
  assumption: { label: "Assumption", cls: "border-border text-muted-foreground", title: "Our reading where the law is unclear, logged in DECISIONS.md" },
};

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const c = CONF[confidence];
  return (
    <span title={c.title} className={`inline-flex items-center rounded-full border px-1.5 py-px text-[10px] font-medium ${c.cls}`}>
      {c.label}
    </span>
  );
}

export function Notice({ tone, title, children }: { tone: "amber" | "red" | "blue" | "grey"; title: string; children?: React.ReactNode }) {
  const cls = {
    amber: "border-soon/50 bg-soon/10",
    red: "border-overdue/40 bg-overdue/8",
    blue: "border-primary/30 bg-primary/6",
    grey: "border-border bg-muted/60",
  }[tone];
  const Icon = tone === "blue" || tone === "grey" ? InfoIcon : AlertIcon;
  const iconCls = {
    amber: "text-[color:oklch(0.55_0.14_65)]",
    red: "text-[color:var(--overdue)]",
    blue: "text-primary",
    grey: "text-muted-foreground",
  }[tone];
  return (
    <div role={tone === "red" || tone === "amber" ? "alert" : "status"} className={`flex gap-2.5 rounded-2xl border p-3 text-sm ${cls}`}>
      <Icon className={`mt-0.5 shrink-0 ${iconCls}`} />
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        {children && <div className="mt-0.5 text-xs text-muted-foreground">{children}</div>}
      </div>
    </div>
  );
}
