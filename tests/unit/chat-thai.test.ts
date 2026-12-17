import { describe, expect, it } from "vitest";
import { suggestionChips } from "@/lib/chat/fallback";
import { systemPrompt } from "@/lib/chat/prompt";
import { chatRequestSchema } from "@/lib/chat/request";
import { translate } from "@/lib/i18n";
import { PRESETS } from "@/lib/presets";

const THAI = /[\u0E00-\u0E7F]/;
const msg = { id: "u", role: "user", parts: [{ type: "text", text: "hi" }] };

describe("chat in Thai", () => {
  it("tells the model to answer in Thai when the screen is Thai, keeping numbers and citations", () => {
    const th = systemPrompt({}, "th");
    expect(th).toMatch(/answer in Thai/i);
    expect(th).toMatch(/rule ids in square brackets/i);
    expect(systemPrompt({}, "en")).not.toMatch(/answer in Thai/i);
    expect(systemPrompt({})).not.toMatch(/answer in Thai/i);
  });

  it("carries the screen language in the request", () => {
    expect(chatRequestSchema.parse({ messages: [msg], input: null, locale: "th" }).locale).toBe("th");
    expect(chatRequestSchema.safeParse({ messages: [msg], input: null, locale: "fr" }).success).toBe(false);
  });

  it("gives every chip a message that reads as its label in English and in Thai on a Thai screen", () => {
    const sets = [
      suggestionChips(null),
      suggestionChips(null, { hasPin: true }),
      suggestionChips(PRESETS[0].input),
      suggestionChips({ ...PRESETS[0].input, buildingType: "hotel" }),
      suggestionChips({ ...PRESETS[0].input, buildingType: "office" }),
    ];
    for (const chips of sets) {
      for (const c of chips) {
        expect(translate("en", c.msg.key, c.msg.vars)).toBe(c.label);
        expect(translate("th", c.msg.key, c.msg.vars)).toMatch(THAI);
      }
    }
  });
});
