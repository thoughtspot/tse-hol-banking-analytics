"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChatIcon, CloseIcon, SendIcon } from "../icons";
import BanksyMarkdown from "./BanksyMarkdown";
import { useBanksy } from "./BanksyProvider";

const TICK_MS = 1000;
const SECONDS_PER_MINUTE = 60;

function formatElapsed(totalSeconds: number): string {
  if (totalSeconds < SECONDS_PER_MINUTE) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = String(totalSeconds % SECONDS_PER_MINUTE).padStart(2, "0");
  return `${minutes}m ${seconds}s`;
}

export default function BanksyChat() {
  const { isOpen, isThinking, status, messages, closeChat, ask } = useBanksy();
  const [draft, setDraft] = useState("");
  const [tick, setTick] = useState<{ startedAt: number; seconds: number } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const startedAt = status?.startedAt ?? null;
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    inputRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeChat();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, closeChat]);

  // Close when the user clicks outside the chat (including into an embedded
  // ThoughtSpot iframe, which takes focus without bubbling a click to us).
  useEffect(() => {
    if (!isOpen) return;

    function onPointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (dialogRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest("[data-banksy-ignore-outside]")) return;
      closeChat();
    }
    function onWindowBlur() {
      if (document.activeElement instanceof HTMLIFrameElement) closeChat();
    }
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [isOpen, closeChat]);

  // Elapsed time for the current step, measured with performance.now().
  useEffect(() => {
    if (startedAt === null) return;
    const id = setInterval(() => {
      setTick({ startedAt, seconds: Math.floor((performance.now() - startedAt) / 1000) });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [startedAt]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, isThinking]);

  if (!isOpen) return null;

  const elapsedSeconds = tick && tick.startedAt === startedAt ? tick.seconds : 0;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = draft;
    setDraft("");
    void ask(question);
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby="banksy-chat-title"
      className="fixed inset-x-4 bottom-4 z-40 flex max-h-[min(640px,calc(100vh-7rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-navy-950/20 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[400px]"
    >
      <div className="flex items-center gap-3 bg-navy-900 px-4 py-3 text-white">
        <span className="rounded-lg bg-white/10 p-1.5 ring-1 ring-white/15">
          <ChatIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="banksy-chat-title" className="text-sm font-semibold">
            Banksy
          </h2>
          <p className="text-xs text-brand-200">Your banking data assistant</p>
        </div>
        <button
          type="button"
          onClick={closeChat}
          aria-label="Close Banksy chat"
          className="rounded-full p-1.5 text-brand-200 transition-colors hover:bg-white/10 hover:text-white"
        >
          <CloseIcon className="size-5" />
        </button>
      </div>

      <div className="min-h-48 flex-1 space-y-3 overflow-y-auto bg-surface px-4 py-4">
        {messages.length === 0 && (
          <p className="py-8 text-center text-sm text-muted">
            Ask Banksy anything about deposits, cards, lending, and more.
          </p>
        )}
        {messages.map(({ id, role, content, isError }) => (
          <div
            key={id}
            className={`flex ${role === "user" ? "justify-end" : "justify-start"}`}
          >
            {role === "user" ? (
              <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-500 px-3.5 py-2 text-sm text-white">
                {content}
              </p>
            ) : (
              <div
                className={`min-w-0 max-w-[92%] rounded-2xl rounded-bl-md border bg-white px-3.5 py-2 text-sm text-ink ${
                  isError ? "border-red-200 text-red-700" : "border-slate-200"
                }`}
              >
                <BanksyMarkdown content={content} />
              </div>
            )}
          </div>
        ))}
        {isThinking && (
          <p className="text-xs text-muted" aria-live="polite">
            {status?.label ?? "Working…"} · {formatElapsed(elapsedSeconds)}
          </p>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-slate-200 p-3"
      >
        <label htmlFor="banksy-chat-input" className="sr-only">
          Ask Banksy a question
        </label>
        <input
          ref={inputRef}
          id="banksy-chat-input"
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Ask a question…"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-full border border-slate-200 bg-surface px-4 py-2 text-sm outline-none placeholder:text-muted focus:border-brand-500"
        />
        <button
          type="submit"
          disabled={!draft.trim() || isThinking}
          aria-label="Send question"
          className="rounded-full bg-navy-900 p-2.5 text-white transition-colors hover:bg-navy-800 disabled:opacity-40"
        >
          <SendIcon className="size-4" />
        </button>
      </form>
    </div>
  );
}
