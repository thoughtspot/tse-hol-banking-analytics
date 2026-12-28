/**
 * Wire format shared by the browser and /api/banksy. The browser owns the
 * transcript (Anthropic Messages format, tool calls and results included) and
 * sends all of it with every question; the server keeps no conversation state.
 */

export type TextBlock = { type: "text"; text: string };

export type ToolUseBlock = {
  type: "tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
};

export type ToolResultBlock = {
  type: "tool_result";
  tool_use_id: string;
  content: string;
  is_error?: boolean;
};

export type TranscriptBlock = TextBlock | ToolUseBlock | ToolResultBlock;

export type TranscriptMessage = {
  role: "user" | "assistant";
  content: string | TranscriptBlock[];
};

export type StatusPhase = "connecting" | "thinking" | "tool" | "progress";

/** One line of the NDJSON response stream. */
export type BanksyEvent =
  | { type: "status"; phase: StatusPhase; label: string }
  | { type: "text"; delta: string }
  /** Messages this request added to the transcript, in order. */
  | { type: "transcript"; messages: TranscriptMessage[] }
  | { type: "error"; message: string }
  | { type: "done" };

export type BanksyRequestBody = { messages: TranscriptMessage[] };

export const MAX_REQUEST_BYTES = 4_000_000;
export const MAX_TRANSCRIPT_MESSAGES = 200;
