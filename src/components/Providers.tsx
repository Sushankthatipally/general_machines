"use client";

import { MotionConfig } from "motion/react";
import { ThemeProvider, useTheme } from "next-themes";
import { Toaster } from "sonner";
import { useServiceWorker } from "@/lib/pwa";
import { useVisitPing } from "@/lib/notify/ping";

function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  return <Toaster position="bottom-center" theme={resolvedTheme === "dark" ? "dark" : "light"} toastOptions={{ className: "font-sans" }} />;
}

export function Providers({ children }: { children: React.ReactNode }) {
  // Registers the service worker: offers "Update available" and reloads once after a stale-chunk error.
  useServiceWorker();
  useVisitPing();
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
      <ThemedToaster />
    </ThemeProvider>
  );
}
