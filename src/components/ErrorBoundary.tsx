"use client";

import { Component, type ReactNode } from "react";
import { reloadOnChunkError } from "@/lib/pwa";
import { RotateCcw, TriangleExclamationPoint } from "lucide-react";
import { useStore } from "@/lib/store";

interface State {
  error: Error | null;
}

/**
 * Last line of defence for the map and panels: a friendly card with a way out instead of the
 * framework error page. Resetting clears the plot and the share link that may have caused it.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    // A new deploy can leave this tab asking for code chunks that no longer exist: reload once instead.
    if (reloadOnChunkError(error)) return;
    console.error("Plotline hit an error", error);
  }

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
            This plot could not be shown. Reset it and draw again, or try the sample plot.
          </p>
          <button
            type="button"
            onClick={this.reset}
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <RotateCcw size={16} aria-hidden="true" /> Reset plot
          </button>
        </div>
      </div>
    );
  }
}
