"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { reloadOnChunkError } from "@/lib/pwa";
import { RefreshCw, RotateCcw, TriangleExclamationPoint } from "lucide-react";
import { useStore } from "@/lib/store";

interface State {
  error: Error | null;
}

/**
 * Last line of defence for the map and panels: a friendly card with a way out instead of the
 * framework error page. Reload (first) keeps the plot in the link, so a crash never loses it;
 * Reset clears the plot and the share link, for when the plot itself is what breaks.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // A new deploy can leave this tab asking for code chunks that no longer exist: reload once instead.
    if (reloadOnChunkError(error)) return;
    console.error("Plotline hit an error", error, info.componentStack);
  }

  reload = () => {
    window.location.reload();
  };

  reset = () => {
    useStore.getState().clearPlot();
    const url = new URL(window.location.href);
    url.searchParams.delete("p");
    url.searchParams.delete("ar");
    window.history.replaceState(window.history.state, "", url.toString());
    this.setState({ error: null });
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="grid min-h-full place-items-center p-6">
        <div className="w-full max-w-sm rounded-3xl border bg-card p-6 shadow-xl shadow-black/5">
          <span className="grid size-11 place-items-center rounded-2xl bg-overdue/12 text-[color:var(--overdue)]">
            <TriangleExclamationPoint size={22} aria-hidden="true" />
          </span>
          <p className="mt-3 font-heading text-xl font-extrabold tracking-tight">Something went wrong</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Reload to try again; your plot stays in the link. If it keeps happening, reset the plot and draw again.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.reload}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <RefreshCw size={16} aria-hidden="true" /> Reload
            </button>
            <button
              type="button"
              onClick={this.reset}
              className="inline-flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors hover:bg-muted"
            >
              <RotateCcw size={16} aria-hidden="true" /> Reset plot
            </button>
          </div>
        </div>
      </div>
    );
  }
}
