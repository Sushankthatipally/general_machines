"use client";

import type { Design } from "@/lib/types";
import { StatusPill } from "./ui";

export function Checklist({ design }: { design: Design }) {
  return (
    <section aria-labelledby="checks-h">
      <h2 id="checks-h" className="mb-2 text-sm font-semibold">
        Checklist for {design.name.toLowerCase()}
      </h2>
      {design.checks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No checks for this design.</p>
      ) : (
        <ul className="divide-y rounded-2xl border bg-card">
          {design.checks.map((c) => (
            <li key={`${c.ruleId}-${c.label}`} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className={`text-sm ${c.status === "ignored" ? "text-muted-foreground line-through" : ""}`}>
                  {c.label}
                  {c.binding && (
                    <span className="ml-1.5 rounded-full bg-primary/10 px-1.5 py-px align-middle text-[10px] font-semibold text-primary">
                      Binding
                    </span>
                  )}
                </p>
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-xs tabular-nums">
                  <dt className="text-muted-foreground">Design</dt>
                  <dd>{c.actual}</dd>
                  {c.limit && (
                    <>
                      <dt className="text-muted-foreground">Rule</dt>
                      <dd>{c.limit}</dd>
                    </>
                  )}
                </dl>
                {c.note && <p className="mt-0.5 text-xs text-muted-foreground">{c.note}</p>}
              </div>
              <StatusPill status={c.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
