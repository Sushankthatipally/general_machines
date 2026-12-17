import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { translate } from "@/lib/i18n";
import { PRESETS } from "@/lib/presets";
import { renderFacts } from "@/lib/render/facts";
import { renderErrorMessage } from "@/lib/render/request";

const THAI = /[\u0E00-\u0E7F]/;
const input = PRESETS[0].input;
const r = computeFeasibility(input);
if (!r.ok) throw new Error("preset should compute");
const design = r.designs[0];

describe("render screen in Thai", () => {
  it("labels the figures in Thai and keeps English unchanged", () => {
    const en = renderFacts(design, input);
    const th = renderFacts(design, input, "th");
    expect(en.map((f) => f.label)).toEqual(renderFacts(design, input, "en").map((f) => f.label));
    expect(en[0]).toEqual({ label: "Building type", value: "Condo" });
    expect(th).toHaveLength(en.length);
    for (const f of th) expect(f.label).toMatch(THAI);
    expect(th[0].value).toMatch(THAI);
    expect(th.find((f) => f.wide)?.value).toMatch(/กว้าง/);
    expect(en.find((f) => f.wide)?.label).toBe("Road");
  });

  it("explains the daily cap and the other errors in both languages", () => {
    const daily = renderErrorMessage("daily-limit");
    expect(translate("en", daily.key, daily.vars)).toBe("Daily limit reached, try tomorrow.");
    expect(translate("th", daily.key, daily.vars)).toMatch(THAI);
    const rate = renderErrorMessage("rate-limited", 300);
    expect(translate("en", rate.key, rate.vars)).toBe("You have used the 3 renders allowed per 10 minutes. Try again in about 5 min.");
    for (const code of ["no-image", "bad-image", "", "anything"]) {
      const m = renderErrorMessage(code);
      expect(translate("th", m.key, m.vars)).toMatch(THAI);
    }
  });
});
