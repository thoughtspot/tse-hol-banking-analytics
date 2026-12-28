"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  BanksyEvent,
  StatusPhase,
  TranscriptMessage,
} from "@/lib/banksy/protocol";
import BanksyChat from "./BanksyChat";
import { streamBanksy, type BanksyMessage } from "./askBanksy";

export type BanksyStatus = {
  label: string;
  /** `performance.now()` when the current step began. */
  startedAt: number;
};

type BanksyContextValue = {
  isOpen: boolean;
  isThinking: boolean;
  status: BanksyStatus | null;
  messages: readonly BanksyMessage[];
  openChat: () => void;
  closeChat: () => void;
  ask: (question: string) => Promise<void>;
};

const INTERRUPTED_NOTE =
  "(That request ended with an error before I could finish. Anything I started may or may not have completed.)";
const REQUEST_FAILED = "Banksy couldn't complete that request. Please try again.";

const BanksyContext = createContext<BanksyContextValue | null>(null);

export function useBanksy() {
  const context = useContext(BanksyContext);
  if (!context) {
    throw new Error("useBanksy must be used within a BanksyProvider");
  }
  return context;
}

export default function BanksyProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [status, setStatus] = useState<BanksyStatus | null>(null);
  const [messages, setMessages] = useState<BanksyMessage[]>([]);

  // The browser owns the full transcript, including tool calls and results.
  const transcriptRef = useRef<TranscriptMessage[]>([]);
  const busyRef = useRef(false);

  const openChat = useCallback(() => setIsOpen(true), []);
  const closeChat = useCallback(() => setIsOpen(false), []);

  const ask = useCallback(async (question: string) => {
    const content = question.trim();
    setIsOpen(true);
    if (!content || busyRef.current) return;
    busyRef.current = true;

    const userTurn: TranscriptMessage = { role: "user", content };
    const base = transcriptRef.current;
    const assistantId = crypto.randomUUID();
    let appended: TranscriptMessage[] = [];
    let assistantStarted = false;

    const setStep = (phase: StatusPhase, label: string) => {
      // Read the clock here (an event path), never inside the state updater.
      const startedAt = performance.now();
      setStatus((current) =>
        // Progress updates keep the running tool's clock.
        phase === "progress" && current ? { ...current, label } : { label, startedAt },
      );
    };
    const showError = (text: string) =>
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", content: text, isError: true },
      ]);

    function handleEvent(event: BanksyEvent) {
      switch (event.type) {
        case "status":
          setStep(event.phase, event.label);
          break;
        case "text": {
          const { delta } = event;
          if (!assistantStarted) {
            assistantStarted = true;
            setMessages((prev) => [
              ...prev,
              { id: assistantId, role: "assistant", content: delta },
            ]);
          } else {
            setMessages((prev) =>
              prev.map((message) =>
                message.id === assistantId
                  ? { ...message, content: message.content + delta }
                  : message,
              ),
            );
          }
          break;
        }
        case "transcript":
          appended = event.messages;
          break;
        case "error":
          showError(event.message);
          break;
        case "done":
          break;
      }
    }

    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", content },
    ]);
    setIsThinking(true);
    setStep("connecting", "Connecting…");
    try {
      await streamBanksy([...base, userTurn], handleEvent);
    } catch (error) {
      showError(error instanceof Error ? error.message : REQUEST_FAILED);
    } finally {
      const next = [...base, userTurn, ...appended];
      // Keep roles alternating after a failure so the next turn is valid.
      if (next[next.length - 1].role === "user") {
        next.push({ role: "assistant", content: INTERRUPTED_NOTE });
      }
      transcriptRef.current = next;
      busyRef.current = false;
      setStatus(null);
      setIsThinking(false);
    }
  }, []);

  const value = useMemo(
    () => ({ isOpen, isThinking, status, messages, openChat, closeChat, ask }),
    [isOpen, isThinking, status, messages, openChat, closeChat, ask],
  );

  return (
    <BanksyContext value={value}>
      {children}
      <BanksyChat />
    </BanksyContext>
  );
}
