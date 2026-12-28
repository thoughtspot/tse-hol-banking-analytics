import "server-only";

import {
  MAX_TRANSCRIPT_MESSAGES,
  type TranscriptBlock,
  type TranscriptMessage,
} from "./protocol";

const MAX_TEXT_CHARS = 200_000;
const MAX_QUESTION_CHARS = 4_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseBlock(value: unknown): TranscriptBlock | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case "text":
      return typeof value.text === "string" && value.text.length <= MAX_TEXT_CHARS
        ? { type: "text", text: value.text }
        : null;
    case "tool_use":
      return typeof value.id === "string" &&
        typeof value.name === "string" &&
        isRecord(value.input)
        ? { type: "tool_use", id: value.id, name: value.name, input: value.input }
        : null;
    case "tool_result":
      return typeof value.tool_use_id === "string" &&
        typeof value.content === "string" &&
        value.content.length <= MAX_TEXT_CHARS
        ? {
            type: "tool_result",
            tool_use_id: value.tool_use_id,
            content: value.content,
            ...(value.is_error === true ? { is_error: true } : {}),
          }
        : null;
    default:
      return null;
  }
}

function parseMessage(value: unknown): TranscriptMessage | null {
  if (!isRecord(value)) return null;
  if (value.role !== "user" && value.role !== "assistant") return null;

  if (typeof value.content === "string") {
    return value.content.length > 0 && value.content.length <= MAX_TEXT_CHARS
      ? { role: value.role, content: value.content }
      : null;
  }
  if (!Array.isArray(value.content) || value.content.length === 0) return null;

  const blocks: TranscriptBlock[] = [];
  for (const raw of value.content) {
    const block = parseBlock(raw);
    if (!block) return null;
    blocks.push(block);
  }
  return { role: value.role, content: blocks };
}

/**
 * Validates the transcript sent by the browser. It must end with a new,
 * non-empty user question. Returns null when anything is malformed.
 */
export function parseTranscript(body: unknown): TranscriptMessage[] | null {
  if (!isRecord(body) || !Array.isArray(body.messages)) return null;
  const raw = body.messages;
  if (raw.length === 0 || raw.length > MAX_TRANSCRIPT_MESSAGES) return null;

  const messages: TranscriptMessage[] = [];
  for (const item of raw) {
    const message = parseMessage(item);
    if (!message) return null;
    messages.push(message);
  }

  const last = messages[messages.length - 1];
  if (
    messages[0].role !== "user" ||
    last.role !== "user" ||
    typeof last.content !== "string" ||
    last.content.trim().length === 0 ||
    last.content.length > MAX_QUESTION_CHARS
  ) {
    return null;
  }
  return messages;
}
