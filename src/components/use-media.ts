"use client";

import { useSyncExternalStore } from "react";

/** True when the media query matches. The server renders as if it does not, and the client corrects it. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Phones: under 768 px wide. */
export const MOBILE_QUERY = "(max-width: 767px)";
/** Touch screens, where handles and hit areas get bigger. */
export const COARSE_QUERY = "(pointer: coarse)";
