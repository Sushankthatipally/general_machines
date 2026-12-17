"use client";

import { useEffect } from "react";
import { toast } from "sonner";

const RELOAD_KEY = "plotline:chunk-reload";

/** True for the error a browser gives when a build file (JS or CSS chunk) cannot be loaded. */
export function isChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  if (name === "ChunkLoadError") return true;
  return (
    typeof message === "string" &&
    /Loading (CSS )?chunk|Failed to load chunk|dynamically imported module|Importing a module script failed/i.test(message)
  );
}

/**
 * After a deploy, a page loaded from the old build can ask for a chunk the server no longer has.
 * Reload once to get the new build; a second failure within a minute is left to the error screen.
 * Returns true when it reloads.
 */
export function reloadOnChunkError(error: unknown): boolean {
  if (!isChunkLoadError(error)) return false;
  const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
  if (Date.now() - last < 60_000) return false;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
  return true;
}

/** The build this page came from: Next.js adds ?dpl=<build id> to its script URLs. */
function pageVersion(): string | null {
  for (const script of Array.from(document.scripts)) {
    const version = script.src ? new URL(script.src).searchParams.get("dpl") : null;
    if (version) return version;
  }
  return null;
}

function workerVersion(worker: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event) => resolve(String(event.data));
    worker.postMessage({ type: "VERSION" }, [channel.port2]);
    setTimeout(() => resolve(null), 3000);
  });
}

/**
 * Registers the service worker (production only), offers "Update available" when a new
 * deploy's worker is waiting, and reloads once on a missing chunk. Mount once, near the root.
 */
export function useServiceWorker() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => reloadOnChunkError(event.error);
    const onRejection = (event: PromiseRejectionEvent) => reloadOnChunkError(event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);

    let stop = () => {};
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      let updateRequested = false;
      const onControllerChange = () => {
        if (updateRequested) window.location.reload();
      };
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

      const onWaiting = async (worker: ServiceWorker) => {
        if (!navigator.serviceWorker.controller) return;
        // This page already comes from the new build: let the new worker take over quietly.
        const page = pageVersion();
        if (page && (await workerVersion(worker)) === page) {
          worker.postMessage({ type: "SKIP_WAITING" });
          return;
        }
        toast("Update available", {
          id: "sw-update",
          description: "A new version of Plotline is ready.",
          duration: Infinity,
          action: {
            label: "Reload",
            onClick: () => {
              updateRequested = true;
              worker.postMessage({ type: "SKIP_WAITING" });
            },
          },
        });
      };

      let timer: ReturnType<typeof setInterval> | undefined;
      let onVisible = () => {};
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((registration) => {
          if (registration.waiting) void onWaiting(registration.waiting);
          registration.addEventListener("updatefound", () => {
            const worker = registration.installing;
            worker?.addEventListener("statechange", () => {
              if (worker.state === "installed") void onWaiting(worker);
            });
          });
          onVisible = () => {
            if (document.visibilityState === "visible") registration.update().catch(() => {});
          };
          document.addEventListener("visibilitychange", onVisible);
          timer = setInterval(onVisible, 30 * 60_000);
        })
        .catch((error) => console.warn("Service worker not registered", error));

      stop = () => {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
        document.removeEventListener("visibilitychange", onVisible);
        clearInterval(timer);
      };
    }

    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      stop();
    };
  }, []);
}
