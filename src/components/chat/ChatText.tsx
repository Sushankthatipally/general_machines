"use client";

import { parseAnswer, type Inline } from "@/lib/chat/markdown";
import { RULES } from "@/lib/rules/y8";

const BY_ID = new Map(RULES.map((r) => [r.id, r]));

function Cite({ ruleId }: { ruleId: string }) {
  const rule = BY_ID.get(ruleId);
  if (!rule) return null;
  return (
    <button
      type="button"
      title={`${rule.source.document}, ${rule.source.clause}`}
      onClick={() => document.getElementById(`rule-${rule.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
      className="mx-0.5 inline-flex translate-y-[-1px] items-center rounded-full bg-primary/10 px-1.5 py-px align-middle text-[11px] leading-4 font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {rule.nameEn}
    </button>
  );
}

function Inlines({ items }: { items: Inline[] }) {
  return items.map((x, i) => {
    switch (x.kind) {
      case "text":
        return <span key={i}>{x.text}</span>;
      case "bold":
        return (
          <strong key={i} className="font-semibold text-foreground">
            {x.text}
          </strong>
        );
      case "num":
        return (
          <strong key={i} className="font-semibold whitespace-nowrap text-foreground tabular-nums">
            {x.text}
          </strong>
        );
      case "cite":
        return <Cite key={i} ruleId={x.ruleId} />;
    }
  });
}

/** An answer with light markdown: paragraphs, lists, bold numbers and rule chips. The permits note sits apart. */
export function ChatText({ text }: { text: string }) {
  return (
    <div className="space-y-2 leading-relaxed text-foreground/90">
      {parseAnswer(text).map((b, i, all) => {
        switch (b.kind) {
          case "p":
            return (
              <p key={i}>
                <Inlines items={b.inlines} />
              </p>
            );
          case "ul":
            return (
              <ul key={i} className="space-y-1.5 pl-4 marker:text-primary/60 [list-style:disc]">
                {b.items.map((item, j) => (
                  <li key={j} className="pl-0.5">
                    <Inlines items={item} />
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} start={b.start} className="space-y-1.5 pl-5 marker:font-medium marker:text-muted-foreground [list-style:decimal]">
                {b.items.map((item, j) => (
                  <li key={j} className="pl-0.5">
                    <Inlines items={item} />
                  </li>
                ))}
              </ol>
            );
          case "note":
            return (
              <p key={i} className={`text-xs text-muted-foreground ${all[i - 1]?.kind === "note" ? "" : "border-t pt-2"}`}>
                {b.text}
              </p>
            );
        }
      })}
    </div>
  );
}
