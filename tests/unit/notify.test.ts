import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sendMail = vi.fn(async () => ({}));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail }) } }));

import { createGate, deviceOf, isBot, notifyConfig, visitEmail } from "@/lib/notify/visit";

describe("visit notify", () => {
  it("reads config with Gmail defaults and is off without settings", () => {
    const c = notifyConfig({} as NodeJS.ProcessEnv);
    expect(c.host).toBe("smtp.gmail.com");
    expect(c.port).toBe(465);
    expect(c.cooldownMs).toBe(30 * 60_000);
    expect(c.to).toBe("");
  });
  it("skips bots and empty user agents", () => {
    expect(isBot("")).toBe(true);
    expect(isBot("Mozilla/5.0 HeadlessChrome/120")).toBe(true);
    expect(isBot("curl/8.4")).toBe(true);
    expect(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1")).toBe(false);
  });
  it("names the device", () => {
    expect(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120 Safari/537")).toBe("Chrome on macOS");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile")).toBe("Chrome on Android");
  });
  it("sends one email per visitor per cooldown and counts every visit", () => {
    const gate = createGate(30 * 60_000);
    const t = Date.UTC(2026, 11, 18, 6);
    expect(gate("1.1.1.1", t)).toEqual({ send: true, count: 1 });
    expect(gate("1.1.1.1", t + 60_000)).toEqual({ send: false, count: 2 });
    expect(gate("2.2.2.2", t + 60_000)).toEqual({ send: true, count: 3 });
    expect(gate("1.1.1.1", t + 31 * 60_000).send).toBe(true);
  });
  it("writes a plain email with the visit details", () => {
    const m = visitEmail("Plotline", { ip: "1.2.3.4", ua: "Mozilla/5.0 (Windows NT 10.0) Chrome/120", referer: "", path: "/?lang=th" }, "Bangkok, Bangkok, Thailand", "True", 4, 30, new Date(Date.UTC(2026, 11, 18, 6)));
    expect(m.subject).toBe("Plotline: new visitor from Bangkok");
    expect(m.text).toContain("Chrome on Windows");
    expect(m.text).toContain("direct link / typed URL");
    expect(m.text).toContain("Page:      /?lang=th");
    expect(m.text).toContain("Visits today so far: 4");
  });
});
