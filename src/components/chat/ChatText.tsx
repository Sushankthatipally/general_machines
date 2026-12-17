"use client";

import { RULES } from "@/lib/rules/y8";

const BY_ID = new Map(RULES.map((r) => [r.id, r]));

/** Answer text with [rule-id] citations turned into chips that name the rule and its clause. */
export function ChatText({ text }: { text: string }) {
  const pieces = text.replace(/\*\*/g, "").split(/(\[[a-z0-9-]+\])/g);
  return (
    <p className="leading-relaxed whitespace-pre-wrap">
      {pieces.map((piece, i) => {
        const rule = BY_ID.get(piece.slice(1, -1));
        if (!rule || !piece.startsWith("[")) return piece;
        return (
          <button
            key={i}
            type="button"
            title={`${rule.source.document}, ${rule.source.clause}`}
            onClick={() => document.getElementById(`rule-${rule.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
            className="mx-0.5 inline-flex items-center rounded-full border border-primary/30 bg-accent px-1.5 py-px align-baseline text-[11px] font-medium text-accent-foreground hover:bg-primary hover:text-primary-foreground"
          >
            {rule.nameEn}
          </button>
        );
      })}
    </p>
  );
}
