import type { BanksyEvent, TranscriptMessage } from "@/lib/banksy/protocol";

export type BanksyRole = "user" | "assistant";

export type BanksyMessage = {
  id: string;
  role: BanksyRole;
  content: string;
  isError?: boolean;
};

const EVENT_TYPES = new Set(["status", "text", "transcript", "error", "done"]);
const FALLBACK_ERROR = "Banksy couldn't complete that request. Please try again.";

function parseEvent(line: string): BanksyEvent | null {
  try {
    const value: unknown = JSON.parse(line);
    if (
      typeof value === "object" &&
      value !== null &&
      "type" in value &&
      typeof value.type === "string" &&
      EVENT_TYPES.has(value.type)
    ) {
      return value as BanksyEvent;
    }
  } catch {
    // Ignore a malformed line rather than dropping the whole stream.
  }
  return null;
}

async function readErrorMessage(response: Response): Promise<string> {
  if (response.status === 429) return "Banksy is busy. Please wait a moment and try again.";
  const body: unknown = await response.json().catch(() => null);
  return typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
    ? body.error
    : FALLBACK_ERROR;
}

/**
 * Sends the full transcript (ending with the new question) to /api/banksy and
 * calls `onEvent` for each streamed event. Rejects if the request itself fails.
 */
export async function streamBanksy(
  transcript: readonly TranscriptMessage[],
  onEvent: (event: BanksyEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch("/api/banksy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: transcript }),
    signal,
  });
  if (!response.ok || !response.body) {
    throw new Error(await readErrorMessage(response));
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffered += value;
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    for (const line of lines) {
      const event = line.trim() ? parseEvent(line) : null;
      if (event) onEvent(event);
    }
  }
  const last = buffered.trim() ? parseEvent(buffered) : null;
  if (last) onEvent(last);
}
