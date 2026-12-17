/**
 * Email the owner when someone opens the site (off unless NOTIFY_EMAIL_TO and SMTP_* are set).
 * Same setup as the owner's other sites: Gmail over SMTP with an app password, sent in the
 * background so a slow send never delays a page. One email per visitor (IP) per cooldown.
 * Server only: reads secrets from the environment and never sends them to the browser.
 */
import "server-only";
import nodemailer from "nodemailer";

const BOT_HINTS = ["bot", "crawler", "spider", "preview", "curl", "wget", "python-requests", "headless", "monitor", "uptime", "playwright", "lighthouse"];

export type VisitInput = { ip: string; ua: string; referer: string; path: string };

export function notifyConfig(env: NodeJS.ProcessEnv = process.env) {
  return {
    to: env.NOTIFY_EMAIL_TO ?? "",
    host: env.SMTP_HOST || "smtp.gmail.com",
    port: Number(env.SMTP_PORT || 465),
    user: env.SMTP_USER ?? "",
    pass: env.SMTP_PASSWORD ?? "",
    cooldownMs: Number(env.NOTIFY_COOLDOWN_MIN || 30) * 60_000,
    site: env.SITE_NAME || "Plotline",
  };
}

export function isBot(ua: string): boolean {
  const u = ua.toLowerCase();
  return !u || BOT_HINTS.some((h) => u.includes(h));
}

export function deviceOf(ua: string): string {
  const u = ua.toLowerCase();
  const os = ([["iphone", "iPhone"], ["ipad", "iPad"], ["android", "Android"], ["mac os", "macOS"], ["windows", "Windows"], ["linux", "Linux"]] as const).find(([k]) => u.includes(k))?.[1] ?? "Unknown OS";
  const br = ([["edg/", "Edge"], ["chrome/", "Chrome"], ["firefox/", "Firefox"], ["safari/", "Safari"]] as const).find(([k]) => u.includes(k))?.[1] ?? "Unknown browser";
  return `${br} on ${os}`;
}

/** Decides whether this visit sends an email; records it either way. */
export function createGate(cooldownMs: number) {
  const lastSent = new Map<string, number>();
  const today = new Map<string, number>();
  return (ip: string, now = Date.now()) => {
    const day = new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
    for (const d of today.keys()) if (d !== day) today.delete(d);
    const count = (today.get(day) ?? 0) + 1;
    today.set(day, count);
    if (now - (lastSent.get(ip) ?? 0) < cooldownMs) return { send: false, count };
    lastSent.set(ip, now);
    if (lastSent.size > 5000) lastSent.delete(lastSent.keys().next().value as string);
    return { send: true, count };
  };
}

export function visitEmail(site: string, v: VisitInput, place: string, network: string, count: number, cooldownMin: number, now = new Date()) {
  const when = now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " IST";
  const city = place.split(",")[0] || "somewhere";
  return {
    subject: `${site}: new visitor from ${city}`,
    text: [
      `Someone opened ${site}.`,
      "",
      `When:      ${when}`,
      `Where:     ${place}`,
      `Network:   ${network}`,
      `Device:    ${deviceOf(v.ua)}`,
      `Came from: ${v.referer || "direct link / typed URL"}`,
      `Page:      ${v.path}`,
      `IP:        ${v.ip}`,
      "",
      `Visits today so far: ${count}. You get at most one email per visitor every ${cooldownMin} minutes.`,
    ].join("\n"),
  };
}

async function geo(ip: string): Promise<{ place: string; network: string }> {
  try {
    const r = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,isp,org`, { signal: AbortSignal.timeout(4000) });
    const g = (await r.json()) as Record<string, string>;
    if (g.status !== "success") return { place: "Unknown location", network: "unknown" };
    return { place: [g.city, g.regionName, g.country].filter(Boolean).join(", ") || "Unknown location", network: g.isp || g.org || "unknown" };
  } catch {
    return { place: "Unknown location", network: "unknown" };
  }
}

const cfg = notifyConfig();
const gate = createGate(cfg.cooldownMs);
let transport: nodemailer.Transporter | null = null;

export function notifyEnabled(): boolean {
  return Boolean(cfg.to && cfg.user && cfg.pass);
}

/** Records a visit and maybe emails. Returns at once; mail errors are logged, never thrown. */
export function notifyVisit(v: VisitInput): void {
  if (!notifyEnabled() || isBot(v.ua)) return;
  const { send, count } = gate(v.ip);
  if (!send) return;
  void (async () => {
    try {
      const g = await geo(v.ip);
      const mail = visitEmail(cfg.site, v, g.place, g.network, count, cfg.cooldownMs / 60_000);
      transport ??= nodemailer.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.port === 465, auth: { user: cfg.user, pass: cfg.pass } });
      await transport.sendMail({ from: `${cfg.site} <${cfg.user}>`, to: cfg.to, subject: mail.subject, text: mail.text });
    } catch (e) {
      console.error("[notify] send failed:", e instanceof Error ? e.name : "error");
    }
  })();
}
