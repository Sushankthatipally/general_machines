/**
 * Light markdown for chat answers: short paragraphs, bullet and numbered lists, **bold**,
 * numbers with units, and [rule-id] citations. Anything else stays plain text.
 * Safe on half-streamed text: an unclosed ** is hidden instead of shown.
 */
import { PERMITS_NOTE } from "../permits";
import { RULES } from "../rules/y8";
import { DISCLAIMER } from "../value";

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "num"; text: string }
  | { kind: "cite"; ruleId: string };

export type Block =
  | { kind: "p"; inlines: Inline[] }
  | { kind: "ul"; items: Inline[][] }
  | { kind: "ol"; start: number; items: Inline[][] }
  | { kind: "note"; text: string };

const RULE_IDS = new Set<string>(RULES.map((r) => r.id));
const BULLET = /^\s*[-*•]\s+/;
const NUMBERED = /^\s*(\d+)[.)]\s+/;
/** Bold run, citation, or a number followed by a unit ("57.6 m", "9,902 sqm", "195 units"). */
const TOKEN = /\*\*(.+?)\*\*|\[([a-z0-9-]+)\]|(\d[\d,]*(?:\.\d+)?\s?(?:sqm|m|units?|rooms?|floors?|spaces?|%)(?![a-z]))/gi;

function pushText(out: Inline[], text: string) {
  const clean = text.replace(/\*\*/g, "");
  if (!clean) return;
  const last = out.at(-1);
  if (last?.kind === "text") last.text += clean;
  else out.push({ kind: "text", text: clean });
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    pushText(out, text.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) out.push({ kind: "bold", text: m[1] });
    else if (m[2] !== undefined) {
      if (RULE_IDS.has(m[2])) out.push({ kind: "cite", ruleId: m[2] });
      else pushText(out, m[0]);
    } else out.push({ kind: "num", text: m[3] });
  }
  pushText(out, text.slice(at));
  return out;
}

export function parseAnswer(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    // Fine print sits apart as a muted footer: the permits note, source lines, the value disclaimer.
    if (line === PERMITS_NOTE || line === DISCLAIMER || line.startsWith("Sources: ")) {
      blocks.push({ kind: "note", text: line });
      continue;
    }
    const last = blocks.at(-1);
    const numbered = line.match(NUMBERED);
    if (numbered) {
      const item = parseInline(line.slice(numbered[0].length));
      if (last?.kind === "ol") last.items.push(item);
      else blocks.push({ kind: "ol", start: Number(numbered[1]), items: [item] });
    } else if (BULLET.test(line)) {
      const item = parseInline(line.replace(BULLET, ""));
      if (last?.kind === "ul") last.items.push(item);
      else blocks.push({ kind: "ul", items: [item] });
    } else {
      blocks.push({ kind: "p", inlines: parseInline(line) });
    }
  }
  return blocks;
}
