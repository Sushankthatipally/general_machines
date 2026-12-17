import { clientIp } from "@/lib/chat/request";
import { notifyVisit } from "@/lib/notify/visit";

/** The app pings this once per browser session. Scripts (no client id) and the owner's browser never email. */
export async function POST(req: Request): Promise<Response> {
  const h = req.headers;
  const owner = /(?:^|;\s*)pl_me=1(?:;|$)/.test(h.get("cookie") ?? "");
  if (h.get("x-client-id") && !owner) {
    let path = "/";
    try {
      const body = (await req.json()) as { path?: unknown };
      if (typeof body.path === "string") path = body.path.slice(0, 200);
    } catch {}
    notifyVisit({ ip: clientIp(h), ua: (h.get("user-agent") ?? "").slice(0, 300), referer: (h.get("referer") ?? "").slice(0, 200), path });
  }
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
