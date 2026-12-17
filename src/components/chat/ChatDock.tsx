"use client";

import { useChat } from "@ai-sdk/react";
import {
  ArrowUpToLine,
  Banknote,
  Building2,
  Check,
  ChevronRight,
  Copy,
  FileCheck2,
  Footprints,
  Layers,
  MapPin,
  MessageCircle,
  ScanSearch,
  Route,
  SendHorizontal,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { fallbackAnswer, matchChip, suggestionChips, type Chip, type ChipId, type Extras } from "@/lib/chat/fallback";
import { gotoIntent } from "@/lib/chat/goto-request";
import { landAnswer, landIntent } from "@/lib/chat/land-request";
import { geocode, zoomFor } from "@/lib/geocode/client";
import { useMapGoto } from "@/lib/geocode/state";
import { plotAnswer } from "@/lib/chat/plot-request";
import { MAX_INPUT_CHARS } from "@/lib/chat/request";
import type { ChatMessage } from "@/lib/chat/tools";
import { changeToPartial, type InputChange } from "@/lib/chat/what-if";
import { computeFeasibility } from "@/lib/engine";
import { designName, typeName } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/useI18n";
import { useStore } from "@/lib/store";
import type { PlotInput } from "@/lib/types";
import { SHEET_PEEK_PX } from "../MobileSheet";
import { EASE } from "../motion";
import { useFeasibility } from "../use-feasibility";
import { MOBILE_QUERY, useMedia } from "../use-media";
import { AssistantAvatar } from "./Avatar";
import { ChatText } from "./ChatText";
import { GotoCard } from "./GotoCard";
import { LandCard } from "./LandCard";
import { PlotCard } from "./PlotCard";
import { useExtras } from "./use-extras";


const CHIP_ICON: Record<ChipId, LucideIcon> = {
  "why-height": ArrowUpToLine,
  "floor-area": Layers,
  "road-what-if": Route,
  "more-units": Building2,
  permits: FileCheck2,
  nearby: Footprints,
  value: Banknote,
  "make-plot": MapPin,
  "find-land": ScanSearch,
};

let localId = 0;
const nextId = () => `local-${++localId}`;

const textOf = (m: ChatMessage) =>
  m.parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .join("")
    .trim();

/** Chat about the current result. Shown only when NEXT_PUBLIC_CHAT is "1". */
export function ChatDock() {
  if (process.env.NEXT_PUBLIC_CHAT !== "1") return null;
  return <Dock />;
}

function Dock() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [aiOff, setAiOff] = useState(false);
  const mobile = useMedia(MOBILE_QUERY);
  const { locale, t } = useI18n();
  const { input, selectedDesign, ring, result } = useFeasibility();
  const plotAreaSqm = result?.ok ? result.metrics.plotAreaSqm : null;
  const extras = useExtras(input, ring, plotAreaSqm);
  const designId = selectedDesign?.id;
  const hasPin = useStore((s) => s.pin !== null);
  const hasPlot = useStore((s) => s.ring.length >= 3);
  // What the last question was sent with, for the code answer if the AI fails.
  const asked = useRef<{
    /** The question as the code answers read it (a chip's English text). */
    read: string;
    input: PlotInput | null;
    chip?: ChipId;
    designId?: string;
    hasPin: boolean;
    extras: Extras;
    plotAreaSqm: number | null;
  } | null>(null);
  const { messages, setMessages, sendMessage, status } = useChat<ChatMessage>({
    // Any failure (no key, quota, rate limit, timeout, network) switches this session to code answers.
    onError: () => {
      setAiOff(true);
      const a = asked.current;
      if (!a) return;
      setMessages((all) => {
        // A half-streamed AI answer is replaced by the full code answer.
        const kept = all.at(-1)?.role === "assistant" ? all.slice(0, -1) : all;
        return [...kept, localAnswer(a.read, a.input, { chip: a.chip, designId: a.designId, hasPin: a.hasPin, extras: a.extras, plotAreaSqm: a.plotAreaSqm })];
      });
    },
  });
  const busy = status === "submitted" || status === "streaming";
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  // Follow the answer as it streams, unless the reader has scrolled up.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [messages, status, open]);

  /** canonical: the English text of a chip, which the code answers read; the user sees `question`. */
  function ask(question: string, chip?: ChipId, canonical?: string) {
    const q = question.trim();
    const read = canonical ?? q;
    if (!q || busy) return;
    pinned.current = true;
    // "Go to Siam Square" or coordinates: look the place up and fly there, no model needed.
    const place = chip || landIntent(q) ? null : gotoIntent(q);
    if (place) {
      void goTo(q, place.query);
      setText("");
      return;
    }
    // Plot and find-land chips are answered by code on purpose, so they work the same with or without the AI.
    const byCode = chip === "make-plot" || chip === "find-land";
    if (aiOff || byCode) {
      const user: ChatMessage = { id: nextId(), role: "user", parts: [{ type: "text", text: q }] };
      setMessages([...messages, user, localAnswer(read, input, { chip, designId, hasPin, extras, plotAreaSqm, busy: aiOff && !byCode })]);
    } else {
      asked.current = { read, input, chip, designId, hasPin, extras, plotAreaSqm };
      void sendMessage({ text: q }, { body: { input, designId, hasPin, site: extras.site, value: extras.value, locale } });
    }
    setText("");
  }

  async function goTo(question: string, query: string) {
    const id = nextId();
    const say = (parts: ChatMessage["parts"]) => setMessages((all) => all.map((m) => (m.id === id ? { ...m, parts } : m)));
    setMessages((all) => [
      ...all,
      { id: nextId(), role: "user", parts: [{ type: "text", text: question }] },
      { id, role: "assistant", parts: [{ type: "text", text: `Looking up ${query}...` }] },
    ]);
    try {
      const body = await geocode(query);
      const r = body.results[0];
      if (!r) {
        say([{ type: "text", text: body.error ?? `I could not find ${query}. Try a road, a station, a Google Maps link or coordinates like 13.78, 100.51.` }]);
        return;
      }
      useMapGoto.getState().go({ lng: r.lng, lat: r.lat, zoom: zoomFor(r), label: r.name });
      say([
        { type: "text", text: `Going to ${r.name}.` },
        { type: "data-goto", data: { name: r.name, label: r.label === "Coordinates" ? r.name : r.label, lng: r.lng, lat: r.lat } },
      ]);
    } catch {
      say([{ type: "text", text: "Place search did not answer. Try again, or paste coordinates like 13.78, 100.51." }]);
    }
  }

  // Dots sit where the answer will appear, so nothing jumps when the first words arrive.
  const waiting = busy && messages.at(-1)?.role === "user";
  const chips = suggestionChips(input, { hasPin });

  return (
    <AnimatePresence initial={false} mode="wait">
      {!open ? (
        <motion.button
          key="launcher"
          type="button"
          onClick={() => setOpen(true)}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.15, ease: EASE }}
          // Phones: on the left above the camera row (46 px tall, 12 px above the collapsed
          // results sheet), since the map controls fill the right. Under the sheet when it opens.
          style={mobile ? { bottom: SHEET_PEEK_PX + 12 + 46 + 8 } : undefined}
          className={`fixed ${mobile ? "left-3 z-20" : "right-4 bottom-4 z-30"} flex items-center gap-2 rounded-full bg-primary py-2 pr-4 pl-2 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/25 transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none`}
        >
          <span className="grid size-7 place-items-center rounded-full bg-primary-foreground/15">
            <MessageCircle className="size-4" aria-hidden />
          </span>
          {/* "About this plot" only once there is one; before that the chat can make one. */}
          {t(hasPlot ? "chat.launcher" : "chat.launcherNoPlot")}
        </motion.button>
      ) : (
        <motion.section
          key="panel"
          aria-label={t("chat.panel")}
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.2, ease: EASE }}
          style={{ transformOrigin: "bottom right" }}
          // Phones: a full-height sheet over the map and the results sheet. Desktop: a fixed
          // height, so the panel does not grow while an answer streams in.
          className={
            mobile
              ? "fixed inset-0 z-40 flex flex-col overflow-hidden bg-card pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
              : "fixed right-4 bottom-4 z-30 flex h-[min(640px,calc(100vh-2rem))] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border bg-card shadow-2xl shadow-black/10"
          }
        >
          <header className="flex items-center gap-3 border-b px-4 py-3">
            <AssistantAvatar size={32} />
            <div className="min-w-0 flex-1">
              <p className="font-heading text-[15px] leading-tight font-bold tracking-tight">{t("chat.title")}</p>
              <p className="truncate text-xs text-muted-foreground">
                {!selectedDesign
                  ? t("chat.drawToStart")
                  : selectedDesign.id === "envelope-reference"
                    ? t("chat.aboutPlot")
                    : t("chat.about", { name: designName(selectedDesign.name, locale) })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("chat.close")}
              className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden />
            </button>
          </header>

          <div
            ref={scrollRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
            }}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 text-sm"
            aria-live="polite"
          >
            {messages.length === 0 ? (
              <div className="space-y-4">
                <Empty>
                  {input ? t("chat.empty") : t(hasPin ? "chat.emptyNoPlot.pin" : "chat.emptyNoPlot.here")}
                </Empty>
                <div className="space-y-2">
                  {chips.map((c) => (
                    <ChipCard key={c.label} chip={c} disabled={busy} onPick={() => ask(t(c.msg.key, c.msg.vars), c.id, c.label)} />
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {messages.map((m, i) => (
                  <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: EASE }}>
                    <Message message={m} input={input} streaming={busy && i === messages.length - 1} />
                  </motion.div>
                ))}
                {waiting && <Typing />}
              </div>
            )}
          </div>

          {messages.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto border-t px-4 pt-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {chips.map((c) => {
                const Icon = CHIP_ICON[c.id];
                return (
                  <button
                    key={c.label}
                    type="button"
                    disabled={busy}
                    onClick={() => ask(t(c.msg.key, c.msg.vars), c.id, c.label)}
                    className="flex shrink-0 items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs whitespace-nowrap transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
                  >
                    <Icon className="size-3.5 text-primary" aria-hidden />
                    {t(c.msg.key, c.msg.vars)}
                  </button>
                );
              })}
            </div>
          )}

          <form
            className="flex items-center gap-2 px-4 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              ask(text);
            }}
          >
            <label htmlFor="chat-q" className="sr-only">
              {t("chat.question")}
            </label>
            <input
              id="chat-q"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX_INPUT_CHARS}
              placeholder={t(aiOff ? "chat.placeholderBusy" : input ? "chat.placeholder" : "chat.placeholderNoPlot")}
              className="min-w-0 flex-1 rounded-full border bg-background px-4 py-2 text-sm outline-none transition-shadow placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring/30 max-md:text-base"
            />
            <button
              type="submit"
              disabled={busy || !text.trim()}
              aria-label={t("chat.send")}
              className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-[filter,opacity] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-40"
            >
              <SendHorizontal className="size-4" aria-hidden />
            </button>
          </form>
          <p className="border-t bg-muted/50 px-4 py-1.5 text-[11px] text-muted-foreground">{t("chat.notAdvice")}</p>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <AssistantAvatar size={28} />
      <p className="pt-1 leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

function ChipCard({ chip, disabled, onPick }: { chip: Chip; disabled: boolean; onPick: () => void }) {
  const { t } = useI18n();
  const Icon = CHIP_ICON[chip.id];
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      className="group flex w-full items-center gap-3 rounded-2xl border bg-background px-3 py-2.5 text-left transition-[border-color,background-color,transform] hover:-translate-y-px hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 font-medium">{t(chip.msg.key, chip.msg.vars)}</span>
      <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
    </button>
  );
}

/** Three dots and a status line while the answer is on its way. */
function Typing({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex gap-3" role="status">
      <AssistantAvatar size={28} />
      <div className="flex items-center gap-2.5 pt-1.5 text-muted-foreground">
        <span className="flex gap-1" aria-hidden>
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className="size-1.5 rounded-full bg-primary"
              animate={{ opacity: [0.25, 1, 0.25], y: [0, -3, 0] }}
              transition={{ duration: 1, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
            />
          ))}
        </span>
        <span className="text-xs">{label ?? t("chat.reading")}</span>
      </div>
    </div>
  );
}

/**
 * A reply written by code: plot proposals always, and every other answer when the AI is unavailable
 * (then it carries the "AI busy" badge).
 */
function localAnswer(
  question: string,
  input: PlotInput | null,
  o: { chip?: ChipId; designId?: string; hasPin: boolean; extras: Extras; plotAreaSqm: number | null; busy?: boolean },
): ChatMessage {
  const id = o.chip ?? matchChip(question);
  const parts: ChatMessage["parts"] = o.busy === false ? [] : [{ type: "data-fallback", data: { reason: "busy" } }];
  if (id === "find-land") {
    const a = landAnswer(question, { hasPin: o.hasPin, plotAreaSqm: o.plotAreaSqm ?? undefined });
    parts.push({ type: "text", text: a.text });
    if (a.land) parts.push({ type: "data-land", data: a.land });
  } else if (id === "make-plot") {
    const a = plotAnswer(question, o.hasPin);
    parts.push({ type: "text", text: a.text });
    if (a.plot) parts.push({ type: "data-plot", data: a.plot });
  } else if (!input) {
    parts.push({ type: "text", text: "There is no plot yet. Pick a size below to make one, or draw your own on the map." });
  } else if (!id) {
    parts.push({ type: "text", text: "Without the AI I can only answer the suggested questions. Pick one below." });
  } else {
    const a = fallbackAnswer(id, input, computeFeasibility(input), question, o.designId, o.extras);
    parts.push({ type: "text", text: a.text });
    if (a.proposal) parts.push({ type: "data-proposal", data: a.proposal });
  }
  return { id: nextId(), role: "assistant", parts };
}

function Message({ message, input, streaming }: { message: ChatMessage; input: PlotInput | null; streaming: boolean }) {
  const { t } = useI18n();
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-primary-foreground">{textOf(message)}</p>
      </div>
    );
  }
  const text = textOf(message);
  const fallback = message.parts.some((p) => p.type === "data-fallback");
  const runningTool = message.parts.some(
    (p) => p.type === "tool-what_if" && p.state !== "output-available" && p.state !== "output-error",
  );
  return (
    <div className="flex gap-3">
      <AssistantAvatar size={28} />
      <div className="min-w-0 flex-1 space-y-2 pt-0.5">
        {fallback && (
          <p className="inline-flex items-center gap-1.5 rounded-full border border-soon/50 bg-soon/10 px-2.5 py-0.5 text-[11px] font-medium text-[color:oklch(0.5_0.13_65)] dark:text-[color:var(--soon)]">
            <TriangleAlert className="size-3" aria-hidden />
            {t("chat.aiBusy")}
          </p>
        )}
        {message.parts.map((p, i) => {
          switch (p.type) {
            case "text":
              return <ChatText key={i} text={p.text} />;
            case "data-proposal":
              return <Apply key={i} change={p.data} input={input} />;
            case "data-goto":
              return <GotoCard key={i} place={p.data} />;
            case "data-land":
              return <LandCard key={i} query={p.data} />;
            case "tool-find_open_land":
              if (p.state !== "output-available") return null;
              return p.output.ok ? <LandCard key={i} query={p.output.query} /> : <ChatText key={i} text={p.output.message} />;
            case "data-plot":
              return <PlotCard key={i} proposal={p.data} />;
            case "tool-create_plot":
              if (p.state !== "output-available") return null;
              return p.output.ok ? <PlotCard key={i} proposal={p.output.proposal} /> : <ChatText key={i} text={p.output.message} />;
            case "tool-propose_inputs":
              return p.state === "output-available" ? <Apply key={i} change={p.output.change} reason={p.output.reason} input={input} /> : null;
            default:
              return null;
          }
        })}
        {streaming && runningTool && !text && <Typing label={t("chat.rerunning")} />}
        {streaming && !text && !runningTool && <Typing />}
        {!streaming && text && <CopyButton text={text} />}
      </div>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        toast(t("chat.answerCopied"));
        setTimeout(() => setDone(false), 1500);
      }}
      aria-label={t("chat.copyAnswer")}
      className="-ml-1.5 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {done ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}
      {done ? t("chat.copied") : t("chat.copy")}
    </button>
  );
}

function Apply({ change, reason, input }: { change: InputChange; reason?: string; input: PlotInput | null }) {
  const { locale, t } = useI18n();
  const applyInputs = useStore((s) => s.applyInputs);
  const [done, setDone] = useState(false);
  const label = [
    change.roadWidthM !== undefined && `road ${change.roadWidthM} m`,
    change.buildingType && typeName(change.buildingType, locale).toLowerCase(),
    change.disabledRules && (change.disabledRules.length ? `rules off: ${change.disabledRules.join(", ")}` : "all rules on"),
  ]
    .filter(Boolean)
    .join(", ");
  if (!label) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-3 py-2 text-xs">
      <span className="min-w-0">
        <span className="font-medium">{t("chat.try", { change: label })}</span>
        {reason && <span className="block text-muted-foreground">{reason}</span>}
      </span>
      <button
        type="button"
        disabled={done || !input}
        onClick={() => {
          if (!input) return;
          applyInputs(changeToPartial(input, change));
          setDone(true);
        }}
        className="shrink-0 rounded-full bg-primary px-3 py-1 font-medium text-primary-foreground transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
      >
        {done ? t("chat.applied") : t("chat.apply")}
      </button>
    </div>
  );
}
