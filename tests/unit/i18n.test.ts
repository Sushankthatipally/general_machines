import { describe, expect, it } from "vitest";
import { computeFeasibility } from "@/lib/engine";
import { explainLimits } from "@/lib/explain";
import { en } from "@/lib/i18n/en";
import { th } from "@/lib/i18n/th";
import {
  detectLocale,
  designName,
  explanationText,
  formatArea,
  formatDate,
  formatDistance,
  formatMinutes,
  formatPerWah,
  formatRaiNganWah,
  formatTHB,
  lineShareUrl,
  raiNganWah,
  ruleName,
  translate,
  typeName,
} from "@/lib/i18n";
import type { PlotInput } from "@/lib/types";
import { SQ40, input, road } from "./helpers";

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const forms = (m: unknown) => (typeof m === "string" ? [m] : Object.values(m as Record<string, string>));

describe("dictionaries", () => {
  it("Thai has every English key and no others", () => {
    expect(Object.keys(th).sort()).toEqual(Object.keys(en).sort());
  });

  it("every Thai message uses the same variables as the English one", () => {
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      const want = vars(forms(en[k]).join(" "));
      for (const f of forms(th[k])) expect([k, [...new Set(vars(f))]]).toEqual([k, [...new Set(want)]]);
    }
  });

  it("no message has an em or en dash, and every Thai message has Thai in it or is a code", () => {
    for (const m of [...Object.values(en), ...Object.values(th)].flatMap(forms)) expect(m).not.toMatch(/[\u2013\u2014]/);
    const thai = /[\u0e00-\u0e7f]/;
    const untranslated = (Object.keys(th) as (keyof typeof th)[]).filter((k) => !forms(th[k]).every((f) => thai.test(f)));
    expect(untranslated.sort()).toEqual(["lang.en", "ui.plotSummary", "ui.view3d"]);
  });
});

describe("translate", () => {
  it("fills variables and picks English plurals", () => {
    expect(translate("en", "land.count", { count: 1 })).toBe("1 open spot");
    expect(translate("en", "land.count", { count: 3 })).toBe("3 open spots");
    expect(translate("th", "land.count", { count: 3 })).toBe("ที่ว่าง 3 แปลง");
    expect(translate("en", "value.proForma", { name: "Tower" })).toBe("Quick pro forma: Tower");
  });
});

describe("formatters", () => {
  it("rai-ngan-wah", () => {
    expect(raiNganWah(1600)).toEqual({ rai: 1, ngan: 0, wah: 0 });
    // 1 rai 2 ngan 47 sq wah = 647 sq wah = 2,588 sqm
    expect(formatRaiNganWah(2588, "th")).toBe("1 ไร่ 2 งาน 47 ตร.ว.");
    expect(formatRaiNganWah(2588, "en")).toBe("1 rai 2 ngan 47 sq wah");
    expect(formatRaiNganWah(400, "th")).toBe("1 งาน");
    expect(formatRaiNganWah(0, "th")).toBe("0 ตร.ว.");
    // 99.8 sq wah rounds up into the next ngan
    expect(raiNganWah(399.2)).toEqual({ rai: 0, ngan: 1, wah: 0 });
    expect(formatArea(1600, "th", "sqm")).toBe("1,600 ตร.ม.");
    expect(formatArea(1600, "en", "thai")).toBe("1 rai");
  });

  it("baht in millions: ล้าน in Thai", () => {
    expect(formatTHB(950_000, "th")).toBe("฿950,000");
    expect(formatTHB(412_500_000, "th")).toBe("฿412.5 ล้าน");
    expect(formatTHB(1_200_000_000, "th")).toBe("฿1,200 ล้าน");
    expect(formatTHB(-3_000_000, "th")).toBe("-฿3 ล้าน");
    expect(formatTHB(412_500_000, "en")).toBe("฿412.5M");
    expect(formatTHB(1_200_000_000, "en")).toBe("฿1.2B");
    expect(formatPerWah(260_000, "th")).toBe("฿260,000 / ตร.ว.");
  });

  it("dates use the Buddhist era in Thai, in Bangkok time", () => {
    const d = new Date("2026-12-17T20:00:00Z"); // 18 Dec 03:00 in Bangkok
    expect(formatDate(d, "th")).toBe("18 ธันวาคม 2569");
    expect(formatDate(d, "en")).toBe("18 December 2026");
  });

  it("distances and minutes", () => {
    expect(formatDistance(347, "th")).toBe("350 ม.");
    expect(formatDistance(1234, "th")).toBe("1.2 กม.");
    expect(formatDistance(1234, "en")).toBe("1.2 km");
    expect(formatMinutes(7, "th")).toBe("7 นาที");
  });
});

describe("detectLocale", () => {
  it("URL beats saved beats browser, and falls back to English", () => {
    expect(detectLocale("?lang=th", "en", ["en-US"])).toBe("th");
    expect(detectLocale("?lang=xx", "th", ["en-US"])).toBe("th");
    expect(detectLocale("", null, ["th-TH", "en"])).toBe("th");
    expect(detectLocale("", null, ["fr-FR"])).toBe("en");
  });
});

describe("engine text in Thai", () => {
  it("rule, type and design names", () => {
    expect(ruleName("far", "th")).toBe("อัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดิน (FAR)");
    expect(ruleName("far", "en")).toBe("Floor area ratio");
    expect(typeName("hotel", "th")).toBe("โรงแรม");
    expect(designName("Tower with podium", "th")).toBe("อาคารทรงสูงบนโพเดียม");
    expect(designName("Something new", "th")).toBe("Something new");
  });

  const thaiAll = (inp: PlotInput) => {
    const ex = explainLimits(computeFeasibility(inp), inp);
    return ex.map((e) => ({ e, th: explanationText(e, "th") }));
  };

  it("1 rai on a 30 m road: regime, height, FAR and footprint sentences are Thai", () => {
    const out = thaiAll(input(SQ40, [road(0, 30)]));
    const by = (topic: string, design?: string) => out.find((o) => o.e.topic === topic && (!design || o.e.designId === design))!;
    expect(by("regime").th).toMatch(/^สร้างอาคารสูงได้/);
    expect(by("height").th).toMatch(/^ความสูงถูกจำกัดโดยถนนกว้าง 30\.0 เมตร ที่ด้านที่ 1/);
    expect(by("floor-area", "tower-podium").th).toMatch(/FAR 6 จำกัดพื้นที่อาคารรวมไว้ที่ 9,600 ตร\.ม\./);
    const fp = by("footprint", "tower-podium");
    expect(fp.th).toMatch(/^พื้นที่ฐานอาคาร/);
    expect(fp.th).toContain(ruleName(fp.e.ruleId, "th"));
    for (const o of out.filter((x) => x.e.topic !== "failing-check")) expect(o.th).toMatch(/[\u0e00-\u0e7f]/);
  });

  it("8 m road: the no high-rise reason and the 23 m cap are Thai", () => {
    const out = thaiAll(input(SQ40, [road(0, 8)]));
    expect(out.find((o) => o.e.topic === "regime")!.th).toBe(
      "สร้างอาคารสูงไม่ได้: ถนนกว้าง 8.0 เมตร แต่อาคารสูงต้องอยู่ริมถนนกว้างอย่างน้อย 10 เมตร อาคารจึงต้องสูงไม่ถึง 23 เมตร และมีพื้นที่รวมไม่ถึง 10,000 ตร.ม.",
    );
    expect(out.find((o) => o.e.topic === "height")!.th).toMatch(/23 เมตร/);
    for (const o of out.filter((x) => x.e.topic !== "failing-check")) expect(o.th).toMatch(/[\u0e00-\u0e7f]/);
  });

  it("English mode returns the engine text unchanged", () => {
    const inp = input(SQ40, [road(0, 30)]);
    for (const e of explainLimits(computeFeasibility(inp), inp)) expect(explanationText(e, "en")).toBe(e.text);
  });
});

describe("LINE share", () => {
  it("builds a line.me text link with the plot URL", () => {
    const u = lineShareUrl("ผลศึกษาที่ดิน", "https://plotline.sushank.dev/?p=abc");
    expect(u.startsWith("https://line.me/R/msg/text/?")).toBe(true);
    expect(decodeURIComponent(u.split("?")[1])).toBe("ผลศึกษาที่ดิน\nhttps://plotline.sushank.dev/?p=abc");
  });
});

describe("Thai address", () => {
  it("joins road, แขวง, เขต, city and postcode from Nominatim parts", async () => {
    const { formatThaiAddress } = await import("@/lib/i18n/address");
    expect(
      formatThaiAddress({ road: "ถนนนครไชยศรี", quarter: "แขวงถนนนครไชยศรี", suburb: "เขตดุสิต", city: "กรุงเทพมหานคร", postcode: "10300" }),
    ).toBe("ถนนนครไชยศรี แขวงถนนนครไชยศรี เขตดุสิต กรุงเทพมหานคร 10300");
    expect(formatThaiAddress({ city: "กรุงเทพมหานคร" })).toBeNull();
  });
});

describe("reasonText", () => {
  it("drops the design and its number, in English and Thai", async () => {
    const { reasonText } = await import("@/lib/i18n");
    const inp = input(SQ40, [road(0, 30)]);
    const e = explainLimits(computeFeasibility(inp), inp).find((x) => x.topic === "floor-area" && x.designId === "tower-podium")!;
    const name = e.text.split(" stops at ")[0];
    expect(reasonText(e, name, "en")).toMatch(/^FAR 6 caps floor area at 9,600 sqm/);
    expect(reasonText(e, name, "th")).toMatch(/^FAR 6 จำกัดพื้นที่อาคารรวมไว้ที่ 9,600 ตร\.ม\./);
  });
});
