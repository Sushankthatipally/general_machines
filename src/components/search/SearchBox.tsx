"use client";

import { LoaderCircle, MapPin, Navigation, Search, TrainFront, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { OUTSIDE_NOTE, outsideDemoArea } from "@/lib/geocode/area";
import { parseLocation } from "@/lib/geocode/parse";
import { useMapGoto } from "@/lib/geocode/state";
import { geocode, zoomFor } from "@/lib/geocode/client";
import type { GeoResult } from "@/lib/geocode/types";

const DEBOUNCE_MS = 300;

function KindIcon({ kind }: { kind: string }) {
  const Icon = kind === "coordinates" ? Navigation : kind === "station" ? TrainFront : MapPin;
  return <Icon className="size-3.5 shrink-0 text-primary" aria-hidden />;
}

/**
 * Search a place, a road or coordinates, then fly the map there. Arrow keys move through the list,
 * Enter picks the highlighted (or first) result, Escape closes it.
 */
export function SearchBox({ className = "" }: { className?: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<GeoResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const go = useMapGoto((s) => s.go);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const text = q.trim();
    // Under two letters the list is hidden; nothing to fetch.
    if (text.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(
      () => {
        setBusy(true);
        geocode(text, ctrl.signal)
          .then((b) => {
            setResults(b.results);
            setActive(0);
            setNote(b.error ?? (b.offline ? "Place search is offline; showing names from our own map." : b.results.length ? null : "Nothing found."));
          })
          .catch((e: unknown) => {
            if (!(e instanceof DOMException && e.name === "AbortError")) setNote("Search failed. Try again.");
          })
          .finally(() => setBusy(false));
      },
      parseLocation(text) ? 0 : DEBOUNCE_MS,
    );
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  function pick(r: GeoResult) {
    go({ lng: r.lng, lat: r.lat, zoom: zoomFor(r), label: r.name });
    setQ(r.name);
    setOpen(false);
    setNote(outsideDemoArea(r) ? OUTSIDE_NOTE : null);
    inputRef.current?.blur();
  }

  const showList = open && q.trim().length >= 2 && (results.length > 0 || !!note);

  return (
    <div className={`relative w-72 max-w-full ${className}`}>
      <div className="flex items-center gap-2 rounded-full border bg-card/95 px-3 py-1.5 shadow-lg backdrop-blur focus-within:ring-2 focus-within:ring-ring">
        {busy ? (
          <LoaderCircle className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden />
        ) : (
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <input
          ref={inputRef}
          role="combobox"
          aria-label="Search a place, road or coordinates"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
          value={q}
          maxLength={120}
          placeholder="Search a place, road or 13.78, 100.51"
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setNote(null);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const r = results[active] ?? results[0];
              if (r) pick(r);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground max-md:text-base"
        />
        {q && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQ("");
              setNote(null);
              inputRef.current?.focus();
            }}
            className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        )}
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Places"
          className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-72 overflow-y-auto rounded-2xl border bg-card p-1 shadow-xl"
        >
          {results.map((r, i) => (
            <li
              key={`${r.source}-${r.name}-${r.lng}-${r.lat}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(r)}
              className={`flex cursor-pointer items-start gap-2 rounded-xl px-2.5 py-2 text-sm ${i === active ? "bg-primary/8" : ""}`}
            >
              <span className="pt-0.5">
                <KindIcon kind={r.kind} />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{r.name}</span>
                {r.label !== r.name && <span className="block truncate text-xs text-muted-foreground">{r.label}</span>}
              </span>
            </li>
          ))}
          {note && <li className="px-2.5 py-2 text-xs text-muted-foreground">{note}</li>}
        </ul>
      )}
      {!showList && note && (
        <p role="status" className="mt-1.5 rounded-xl border border-soon/50 bg-soon/10 px-2.5 py-1 text-xs text-foreground shadow">
          {note}
        </p>
      )}
    </div>
  );
}
