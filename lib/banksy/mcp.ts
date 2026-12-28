import "server-only";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

/**
 * Connection to the Spotter MCP server for the duration of one chat request.
 * Calls run against ThoughtSpot as the owner of the bearer token.
 */

const CLIENT_INFO = { name: "bankalytics-banksy", version: "1.0.0" };
const MAX_TOOL_PAGES = 20;
// A tool call fails if the server is silent this long; progress resets it.
const TOOL_IDLE_TIMEOUT_MS = 5 * 60_000;
const TOOL_TOTAL_TIMEOUT_MS = 20 * 60_000;
const MAX_TOOL_RESULT_CHARS = 60_000;
const MAX_ERROR_CHARS = 500;
const URL_END_PATTERN = "[^\\s\"'<>)\\]]*";
const REMOVED_LINK = "[link removed]";

export type McpTool = {
  name: string;
  description: string;
  input_schema: { type: "object"; [key: string]: unknown };
};

export type ToolOutcome = { text: string; isError: boolean };

export type ToolProgress = { progress: number; total?: number; message?: string };

export type McpSession = {
  tools: McpTool[];
  callTool: (
    name: string,
    input: Record<string, unknown>,
    options: { signal: AbortSignal; onProgress: (progress: ToolProgress) => void },
  ) => Promise<ToolOutcome>;
  close: () => Promise<void>;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Banksy users cannot open ThoughtSpot, so links to it never reach the model
 * (and so never reach the chat). The tools' text is otherwise passed through.
 */
export function removeThoughtSpotLinks(text: string, host: string): string {
  const pattern = new RegExp(
    `(?:https?:)?//${escapeRegExp(host)}${URL_END_PATTERN}`,
    "gi",
  );
  return text.replace(pattern, REMOVED_LINK);
}

function toInputSchema(schema: unknown): McpTool["input_schema"] {
  const rest: Record<string, unknown> = { ...(schema as Record<string, unknown>) };
  delete rest.$schema;
  return { ...rest, type: "object" };
}

export async function openMcpSession(options: {
  url: string;
  token: string;
  host: string;
}): Promise<McpSession> {
  const transport = new StreamableHTTPClientTransport(new URL(options.url), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${options.token}`,
        "x-ts-host": options.host,
      },
    },
  });
  const client = new Client(CLIENT_INFO);
  await client.connect(transport);

  try {
    // Load every tool the server offers, following pagination to the end.
    const tools: McpTool[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_TOOL_PAGES; page += 1) {
      const result = await client.listTools(cursor ? { cursor } : undefined);
      for (const tool of result.tools) {
        tools.push({
          name: tool.name,
          description: tool.description ?? "",
          input_schema: toInputSchema(tool.inputSchema),
        });
      }
      cursor = result.nextCursor;
      if (!cursor) break;
    }

    return {
      tools,
      close: () => client.close(),
      callTool: async (name, input, { signal, onProgress }) => {
        const result = await client.callTool(
          { name, arguments: input },
          undefined,
          {
            signal,
            onprogress: onProgress,
            timeout: TOOL_IDLE_TIMEOUT_MS,
            resetTimeoutOnProgress: true,
            maxTotalTimeout: TOOL_TOTAL_TIMEOUT_MS,
          },
        );
        return {
          text: removeThoughtSpotLinks(formatToolContent(result), options.host).slice(
            0,
            MAX_TOOL_RESULT_CHARS,
          ),
          isError: result.isError === true,
        };
      },
    };
  } catch (error) {
    await client.close().catch(() => undefined);
    throw error;
  }
}

function formatToolContent(result: Record<string, unknown>): string {
  const parts: string[] = [];
  if (Array.isArray(result.content)) {
    for (const block of result.content) {
      if (
        typeof block === "object" &&
        block !== null &&
        "type" in block &&
        block.type === "text" &&
        "text" in block &&
        typeof block.text === "string"
      ) {
        parts.push(block.text);
      }
    }
  }
  if (parts.length === 0 && result.structuredContent !== undefined) {
    parts.push(JSON.stringify(result.structuredContent));
  }
  return parts.join("\n") || "(the tool returned no content)";
}

/** A short, model-facing description of a failed tool call. */
export function describeToolError(error: unknown): string {
  const message = error instanceof Error ? error.message : "unknown error";
  return `Tool call failed or was interrupted (it may or may not have completed): ${message.slice(0, MAX_ERROR_CHARS)}`;
}
