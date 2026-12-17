"use client";

import { useChat } from "@ai-sdk/react";
import { MessageCircle, SendHorizontal, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { fallbackAnswer, matchChip, suggestionChips, type ChipId } from "@/lib/chat/fallback";
import { MAX_INPUT_CHARS } from "@/lib/chat/request";
import type { ChatMessage } from "@/lib/chat/tools";
import { changeToPartial, type InputChange } from "@/lib/chat/what-if";
import { computeFeasibility } from "@/lib/engine";
import { useStore } from "@/lib/store";
import type { PlotInput } from "@/lib/types";
import { SHEET_PEEK_PX } from "../MobileSheet";
import { EASE } from "../motion";
import { useFeasibility } from "../use-feasibility";
import { MOBILE_QUERY, useMedia } from "../use-media";
import { ChatText } from "./ChatText";

const NOT_ADVICE = "Explains the rules this tool applies. Not legal advice or approval.";
const NO_AI = "AI is unavailable right now. The suggestions still work, answered straight from the engine.";

let localId = 0;
const nextId = () => `local-${++localId}`;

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
  const { input } = useFeasibility();
  // The plot as it was when the last question was sent, for the code answer if the AI fails.
  const askedWith = useRef<PlotInput | null>(null);
  const { messages, setMessages, sendMessage, status } = useChat<ChatMessage>({
    // Any failure (no key, quota, rate limit, network) switches this session to code answers.
    onError: () => {
      setAiOff(true);
      const plot = askedWith.current;
      if (!plot) return;
      setMessages((all) => {
        const lastUser = [...all].reverse().find((m) => m.role === "user");
        const q = lastUser?.parts.find((p) => p.type === "text")?.text ?? "";
        return [...all, localAnswer(q, plot)];
      });
    },
  });
  const busy = status === "submitted" || status === "streaming";
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, open]);

  function ask(question: string, chip?: ChipId) {
    const q = question.trim();
    if (!q || !input || busy) return;
    if (aiOff) {
      const user: ChatMessage = { id: nextId(), role: "user", parts: [{ type: "text", text: q }] };
      setMessages([...messages, user, localAnswer(q, input, chip)]);
    } else {
      askedWith.current = input;
      void sendMessage({ text: q }, { body: { input } });
    }
    setText("");
  }

  // Reduced motion is handled app-wide by MotionConfig: movement is dropped, fades stay.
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
          className={`fixed ${mobile ? "left-3 z-20" : "right-4 bottom-4 z-30"} flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-lg hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none`}
        >
          <MessageCircle className="size-4" aria-hidden />
          Ask about this plot
        </motion.button>
      ) : (
        <motion.section
          key="panel"
          aria-label="Chat about this plot"
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.2, ease: EASE }}
          style={{ transformOrigin: "bottom right" }}
          // Phones: a full-height sheet over the map and the results sheet.
          className={
            mobile
              ? "fixed inset-0 z-40 flex flex-col overflow-hidden bg-card pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
              : "fixed right-4 bottom-4 z-30 flex max-h-[min(640px,80vh)] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl"
          }
        >
          <header className="flex items-center justify-between border-b px-4 py-2.5">
            <p className="text-sm font-semibold">Ask about this plot</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm" aria-live="polite">
            {!input && <p className="text-muted-foreground">Draw a plot first. Then ask why a limit applies, or what changes if the road were wider.</p>}
            {input && messages.length === 0 && (
              <p className="text-muted-foreground">Ask about the rules and numbers for this plot. Answers cite the rule they come from.</p>
            )}
            {messages.map((m) => (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, ease: EASE }}
              >
                <Message message={m} input={input} />
              </motion.div>
            ))}
            {busy && <p className="text-muted-foreground">Thinking...</p>}
            {aiOff && <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">{NO_AI}</p>}
            <div ref={endRef} />
          </div>

          {input && (
            <div className="flex flex-wrap gap-1.5 border-t px-4 pt-2.5">
              {suggestionChips(input).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  disabled={busy}
                  onClick={() => ask(c.label, c.id)}
                  className="rounded-full border bg-background px-2.5 py-1 text-xs hover:bg-muted disabled:opacity-50"
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}

          <form
            className="flex items-center gap-2 px-4 py-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              ask(text);
            }}
          >
            <label htmlFor="chat-q" className="sr-only">
              Your question
            </label>
            <input
              id="chat-q"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX_INPUT_CHARS}
              disabled={!input}
              placeholder={input ? "Why can't I build higher?" : "Draw a plot first"}
              className="min-w-0 flex-1 rounded-full border bg-background px-3 py-1.5 text-sm outline-none max-md:text-base focus-visible:ring-2 focus-visible:ring-ring"
            />
            <button
              type="submit"
              disabled={!input || busy || !text.trim()}
              aria-label="Send"
              className="rounded-full bg-primary p-2 text-primary-foreground disabled:opacity-40"
            >
              <SendHorizontal className="size-4" aria-hidden />
            </button>
          </form>
          <p className="border-t bg-muted/60 px-4 py-1.5 text-[11px] text-muted-foreground">{NOT_ADVICE}</p>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

/** A reply written by code from the engine result, for when the AI is unavailable. */
function localAnswer(question: string, input: PlotInput, chip?: ChipId): ChatMessage {
  const id = chip ?? matchChip(question);
  const parts: ChatMessage["parts"] = [];
  if (!id) {
    parts.push({ type: "text", text: "Without the AI I can only answer the suggestions below." });
  } else {
    const a = fallbackAnswer(id, input, computeFeasibility(input), question);
    parts.push({ type: "text", text: a.text });
    if (a.proposal) parts.push({ type: "data-proposal", data: a.proposal });
  }
  return { id: nextId(), role: "assistant", parts };
}

function Message({ message, input }: { message: ChatMessage; input: PlotInput | null }) {
  if (message.role === "user") {
    const t = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    return <p className="ml-8 rounded-2xl bg-accent px-3 py-2 text-accent-foreground">{t}</p>;
  }
  return (
    <div className="mr-4 space-y-2">
      {message.parts.map((p, i) => {
        switch (p.type) {
          case "text":
            return <ChatText key={i} text={p.text} />;
          case "data-proposal":
            return <Apply key={i} change={p.data} input={input} />;
          case "tool-what_if":
            return p.state === "output-available" || p.state === "output-error" ? null : (
              <p key={i} className="text-xs text-muted-foreground">
                Rerunning the engine...
              </p>
            );
          case "tool-propose_inputs":
            return p.state === "output-available" ? (
              <Apply key={i} change={p.output.change} reason={p.output.reason} input={input} />
            ) : null;
          default:
            return null;
        }
      })}
    </div>
  );
}

function Apply({ change, reason, input }: { change: InputChange; reason?: string; input: PlotInput | null }) {
  const applyInputs = useStore((s) => s.applyInputs);
  const [done, setDone] = useState(false);
  const label = [
    change.roadWidthM !== undefined && `road ${change.roadWidthM} m`,
    change.buildingType && change.buildingType,
    change.disabledRules && (change.disabledRules.length ? `rules off: ${change.disabledRules.join(", ")}` : "all rules on"),
  ]
    .filter(Boolean)
    .join(", ");
  if (!label) return null;
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2 text-xs">
      <span>
        <span className="font-medium">Try {label}</span>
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
        className="shrink-0 rounded-full bg-primary px-3 py-1 font-medium text-primary-foreground disabled:opacity-50"
      >
        {done ? "Applied" : "Apply"}
      </button>
    </div>
  );
}
