import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { getThoughtSpotToken } from "@/lib/thoughtspot/token-service";
import { readBanksyConfig } from "./config";
import {
  describeToolError,
  openMcpSession,
  removeThoughtSpotLinks,
  type McpSession,
  type ToolProgress,
} from "./mcp";
import { buildSystemPrompt } from "./prompt";
import type {
  BanksyEvent,
  ToolResultBlock,
  ToolUseBlock,
  TranscriptBlock,
  TranscriptMessage,
} from "./protocol";

const MAX_MODEL_TURNS = 40;
const MODEL_MAX_RETRIES = 2;
const PARAGRAPH_BREAK = "\n\n";

/** An error whose message is safe to show to the user. */
export class BanksyStageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BanksyStageError";
  }
}

type Emit = (event: BanksyEvent) => void;

function toBlocks(content: Anthropic.ContentBlock[]): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = [];
  for (const block of content) {
    if (block.type === "text" && block.text.length > 0) {
      blocks.push({ type: "text", text: block.text });
    } else if (block.type === "tool_use") {
      blocks.push({
        type: "tool_use",
        id: block.id,
        name: block.name,
        input: (block.input ?? {}) as Record<string, unknown>,
      });
    }
  }
  return blocks;
}

function progressLabel(tool: string, progress: ToolProgress): string {
  if (progress.message) return `${tool}: ${progress.message}`;
  if (progress.total) {
    return `${tool}: ${Math.round((progress.progress / progress.total) * 100)}%`;
  }
  return `${tool}: working…`;
}

async function runTool(
  session: McpSession,
  host: string,
  call: ToolUseBlock,
  signal: AbortSignal,
  emit: Emit,
): Promise<ToolResultBlock> {
  emit({ type: "status", phase: "tool", label: `Running ${call.name}…` });
  // Tool names are the only thing Banksy logs.
  console.log(`[banksy] tool: ${call.name}`);
  try {
    const outcome = await session.callTool(call.name, call.input, {
      signal,
      onProgress: (progress) =>
        emit({
          type: "status",
          phase: "progress",
          label: progressLabel(call.name, progress),
        }),
    });
    return {
      type: "tool_result",
      tool_use_id: call.id,
      content: outcome.text,
      ...(outcome.isError ? { is_error: true } : {}),
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return {
      type: "tool_result",
      tool_use_id: call.id,
      content: removeThoughtSpotLinks(describeToolError(error), host),
      is_error: true,
    };
  }
}

/**
 * Runs the agent loop for one question. `appended` receives each message this
 * request adds to the transcript, always as complete units (a tool call and
 * its results are added together), so it is safe to send back after a failure.
 */
export async function runBanksy(options: {
  history: readonly TranscriptMessage[];
  appended: TranscriptMessage[];
  emit: Emit;
  signal: AbortSignal;
}): Promise<void> {
  const { history, appended, emit, signal } = options;
  emit({ type: "status", phase: "connecting", label: "Connecting…" });

  let config: ReturnType<typeof readBanksyConfig>;
  try {
    config = readBanksyConfig();
  } catch {
    throw new BanksyStageError("Banksy isn't configured yet. Check the server settings.");
  }

  let token: string;
  try {
    token = (await getThoughtSpotToken()).token;
  } catch {
    throw new BanksyStageError("Banksy couldn't sign in to the data service.");
  }

  let session: McpSession;
  try {
    session = await openMcpSession({
      url: config.mcpUrl,
      token,
      host: config.thoughtspotHost,
    });
  } catch {
    throw new BanksyStageError("Banksy couldn't reach the analytics service.");
  }

  try {
    const client = new Anthropic({
      baseURL: config.litellmBaseUrl,
      authToken: config.litellmApiKey,
      apiKey: null,
      maxRetries: MODEL_MAX_RETRIES,
    });
    const system = buildSystemPrompt(session.tools);
    const messages: TranscriptMessage[] = [...history];
    let needsBreak = false;

    for (let turn = 0; turn < MAX_MODEL_TURNS; turn += 1) {
      emit({ type: "status", phase: "thinking", label: "Thinking…" });

      let streamedText = false;
      const stream = client.messages.stream(
        {
          model: config.litellmModel,
          max_tokens: config.maxTokens,
          system,
          tools: session.tools,
          messages,
        },
        { signal },
      );
      stream.on("text", (delta) => {
        if (!streamedText) {
          streamedText = true;
          emit({ type: "status", phase: "thinking", label: "Responding…" });
          if (needsBreak) emit({ type: "text", delta: PARAGRAPH_BREAK });
          needsBreak = false;
        }
        emit({ type: "text", delta });
      });

      let final: Anthropic.Message;
      try {
        final = await stream.finalMessage();
      } catch (error) {
        if (signal.aborted) throw error;
        throw new BanksyStageError("Banksy couldn't get a response from the language model.");
      }
      if (streamedText) needsBreak = true;

      const content = toBlocks(final.content);
      const assistant: TranscriptMessage = { role: "assistant", content };
      const calls = content.filter(
        (block): block is ToolUseBlock => block.type === "tool_use",
      );

      if (final.stop_reason !== "tool_use" || calls.length === 0) {
        if (content.length > 0) appended.push(assistant);
        if (final.stop_reason === "max_tokens") {
          emit({ type: "text", delta: `${PARAGRAPH_BREAK}_(My reply was cut off.)_` });
        }
        return;
      }

      const results: ToolResultBlock[] = [];
      for (const call of calls) {
        results.push(await runTool(session, config.thoughtspotHost, call, signal, emit));
      }
      const toolResults: TranscriptMessage = { role: "user", content: results };
      messages.push(assistant, toolResults);
      appended.push(assistant, toolResults);
    }

    emit({
      type: "text",
      delta: `${needsBreak ? PARAGRAPH_BREAK : ""}I reached my step limit before finishing. Ask me to continue and I'll pick up from here.`,
    });
  } finally {
    await session.close().catch(() => undefined);
  }
}
