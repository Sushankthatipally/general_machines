"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import type { RuleRecord, RuleResult } from "@/lib/types";
import type { OkResult } from "../use-feasibility";
import { ChevronIcon, ExternalIcon } from "../icons";
import { ConfidenceBadge, StatusPill } from "./ui";

function RuleRow({ record, res }: { record: RuleRecord; res?: RuleResult }) {
  const disabled = useStore((s) => s.disabledRules.includes(record.id));
  const toggleRule = useStore((s) => s.toggleRule);
  const status = disabled ? "ignored" : (res?.status ?? "info");
  const ignored = status === "ignored";
  const switchId = `rule-switch-${record.id}`;
  return (
    <li id={`rule-${record.id}`} className="scroll-mt-4 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-sm font-medium ${ignored ? "text-muted-foreground line-through" : ""}`}>{record.nameEn}</p>
          <p lang="th" className="text-xs text-muted-foreground">
            {record.nameTh}
          </p>
        </div>
        <StatusPill status={status} />
      </div>

      <p className="mt-2 font-heading text-sm font-bold tabular-nums">
        {res?.valueText ?? record.valueText}
        {res?.valueText && res.valueText !== record.valueText && (
          <span className="ml-1.5 font-sans text-xs font-normal text-muted-foreground">rule: {record.valueText}</span>
        )}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{record.whatItDoes}</p>
      {res?.detail && <p className="mt-1 text-xs text-muted-foreground">{res.detail}</p>}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          {record.source.url ? (
            <a
              href={record.source.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 underline decoration-border underline-offset-2 hover:text-foreground"
            >
              {record.source.document}, {record.source.clause}
              <ExternalIcon width={11} height={11} />
            </a>
          ) : (
            <span>
              {record.source.document}, {record.source.clause}
            </span>
          )}
          <ConfidenceBadge confidence={record.confidence} />
        </div>
        {record.toggleable && (
          <label htmlFor={switchId} className="flex cursor-pointer items-center gap-2 text-xs">
            {disabled ? "Off" : "On"}
            <button
              id={switchId}
              type="button"
              role="switch"
              aria-checked={!disabled}
              aria-label={`Apply ${record.nameEn}`}
              onClick={() => toggleRule(record.id)}
              className={`relative h-5 w-9 rounded-full transition-colors ${disabled ? "bg-input" : "bg-primary"}`}
            >
              <span
                className={`absolute top-0.5 left-0 size-4 rounded-full bg-white shadow transition-transform ${disabled ? "translate-x-0.5" : "translate-x-4"}`}
              />
            </button>
          </label>
        )}
      </div>
    </li>
  );
}

export function RulesList({ result }: { result: OkResult }) {
  const [open, setOpen] = useState(true);
  const buildingType = useStore((s) => s.buildingType);
  const byId = new Map(result.rules.map((r) => [r.ruleId, r]));
  const records = result.ruleRecords.filter((r) => r.appliesTo.includes(buildingType));
  const envelope = records.filter((r) => r.kind === "envelope");
  const checks = records.filter((r) => r.kind === "check");
  return (
    <section className="rounded-2xl border bg-card">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 p-3 text-left"
      >
        <span>
          <span className="block text-sm font-semibold">Rules for this plot</span>
          <span className="block text-xs text-muted-foreground">
            {records.length} rules. Switch off a shape rule to see what it does.
          </span>
        </span>
        <ChevronIcon className={`shrink-0 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="border-t">
          {envelope.length > 0 && (
            <>
              <p className="bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">Shape the building</p>
              <ul className="divide-y">
                {envelope.map((r) => (
                  <RuleRow key={r.id} record={r} res={byId.get(r.id)} />
                ))}
              </ul>
            </>
          )}
          {checks.length > 0 && (
            <>
              <p className="border-t bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">Checked against each design</p>
              <ul className="divide-y">
                {checks.map((r) => (
                  <RuleRow key={r.id} record={r} res={byId.get(r.id)} />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
