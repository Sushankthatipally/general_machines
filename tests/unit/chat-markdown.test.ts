import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/chat/markdown";
import { PERMITS_NOTE } from "@/lib/permits";
import { DISCLAIMER } from "@/lib/value";

describe("answer markdown", () => {
  it("splits paragraphs, bullet lists and numbered lists", () => {
    const blocks = parseAnswer("First line.\n\n* one\n- two\n\n1. a\n2. b\nAfter.");
    expect(blocks.map((b) => b.kind)).toEqual(["p", "ul", "ol", "p"]);
    const ul = blocks[1];
    if (ul.kind !== "ul") throw new Error();
    expect(ul.items).toHaveLength(2);
    expect(ul.items[0]).toEqual([{ kind: "text", text: "one" }]);
    const ol = blocks[2];
    if (ol.kind !== "ol") throw new Error();
    expect(ol.start).toBe(1);
    expect(ol.items).toHaveLength(2);
  });

  it("turns known rule ids into citations and leaves other brackets as text", () => {
    const [p] = parseAnswer("Capped [far] and [whyThisLimit].");
    if (p.kind !== "p") throw new Error();
    expect(p.inlines).toContainEqual({ kind: "cite", ruleId: "far" });
    expect(p.inlines.some((x) => x.kind === "cite" && x.ruleId === "whyThisLimit")).toBe(false);
    expect(p.inlines.map((x) => ("text" in x ? x.text : "")).join("")).toContain("[whyThisLimit]");
  });

  it("bolds **marked** text and numbers with units", () => {
    const [p] = parseAnswer("The **tower** is 57.6 m tall with 9,902 sqm and 195 units, 5 more than before.");
    if (p.kind !== "p") throw new Error();
    expect(p.inlines).toContainEqual({ kind: "bold", text: "tower" });
    expect(p.inlines).toContainEqual({ kind: "num", text: "57.6 m" });
    expect(p.inlines).toContainEqual({ kind: "num", text: "9,902 sqm" });
    expect(p.inlines).toContainEqual({ kind: "num", text: "195 units" });
    const [q] = parseAnswer("The hotel has 212 rooms.");
    if (q.kind !== "p") throw new Error();
    expect(q.inlines).toContainEqual({ kind: "num", text: "212 rooms" });
    expect(p.inlines.some((x) => x.kind === "num" && x.text.startsWith("5 m"))).toBe(false);
  });

  it("keeps the permits note as its own block", () => {
    const blocks = parseAnswer(`- Building permit: district office.\n${PERMITS_NOTE}`);
    expect(blocks.at(-1)).toEqual({ kind: "note", text: PERMITS_NOTE });
  });

  it("keeps source lines and the value disclaimer as muted notes too", () => {
    const blocks = parseAnswer(`Market range: 1 to 2.\nSources: The Nation (2026-12-05).\n${DISCLAIMER}`);
    expect(blocks.map((b) => b.kind)).toEqual(["p", "note", "note"]);
  });

  it("hides an unclosed ** while the answer is still streaming", () => {
    const [p] = parseAnswer("Height is **57.");
    if (p.kind !== "p") throw new Error();
    expect(JSON.stringify(p.inlines)).not.toContain("**");
  });
});
