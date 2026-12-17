"use client";

import { useEffect } from "react";

/** One ping per browser session. Open the site once with ?me=1 to mark this browser as the owner's (no emails). */
export function useVisitPing(): void {
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("me") === "1") {
        document.cookie = "pl_me=1; path=/; max-age=31536000; samesite=lax";
        return;
      }
      if (sessionStorage.getItem("pl-visit")) return;
      sessionStorage.setItem("pl-visit", "1");
      let id = localStorage.getItem("pl-client");
      if (!id) {
        id = Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem("pl-client", id);
      }
      void fetch("/api/visit", {
        method: "POST",
        headers: { "content-type": "application/json", "x-client-id": id },
        body: JSON.stringify({ path: url.pathname + (url.search.length > 120 ? "" : url.search) }),
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }, []);
}
