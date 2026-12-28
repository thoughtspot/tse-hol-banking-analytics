import "server-only";

/**
 * Reads the Banksy settings from the environment. Values in .env.local are
 * often pasted with quotes, trailing slashes, inline comments, or without a
 * scheme, so every value is cleaned before use. Values are never logged.
 */

const DEFAULT_MAX_TOKENS = 16_000;
const MIN_MAX_TOKENS = 256;
const MAX_MAX_TOKENS = 128_000;
const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;
const INLINE_COMMENT_PATTERN = /\s+#.*$/;
const QUOTE_PATTERN = /^["'`]+|["'`]+$/g;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export class BanksyConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BanksyConfigError";
  }
}

export type BanksyConfig = {
  litellmBaseUrl: string;
  litellmApiKey: string;
  litellmModel: string;
  maxTokens: number;
  mcpUrl: string;
  /** Host (with port, if any) sent to the MCP server as `x-ts-host`. */
  thoughtspotHost: string;
};

/** Trims whitespace, surrounding quotes, and a trailing ` # comment`. */
function cleanValue(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(QUOTE_PATTERN, "")
    .trim()
    .replace(INLINE_COMMENT_PATTERN, "")
    .trim()
    .replace(QUOTE_PATTERN, "")
    .trim();
}

function requireValue(name: string): string {
  const value = cleanValue(process.env[name]);
  if (!value) throw new BanksyConfigError(`Missing environment variable ${name}`);
  return value;
}

function parseUrl(name: string, value: string): URL {
  let url: URL;
  try {
    url = new URL(SCHEME_PATTERN.test(value) ? value : `https://${value}`);
  } catch {
    throw new BanksyConfigError(`${name} is not a valid URL`);
  }
  const isLocal = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
    throw new BanksyConfigError(`${name} must use https`);
  }
  return url;
}

function withoutTrailingSlashes(path: string): string {
  return path.replace(/\/+$/, "");
}

/** The Anthropic SDK appends `/v1/messages`, so a pasted `/v1` must go. */
function normalizeLiteLlmUrl(value: string): string {
  const url = parseUrl("LITELLM_URL", value);
  const path = withoutTrailingSlashes(url.pathname).replace(
    /\/v1(\/messages)?$/i,
    "",
  );
  return `${url.origin}${withoutTrailingSlashes(path)}`;
}

function normalizeMcpUrl(value: string): string {
  const url = parseUrl("TS_MCP_URL", value);
  return `${url.origin}${withoutTrailingSlashes(url.pathname)}`;
}

function parseMaxTokens(raw: string | undefined): number {
  const parsed = Number.parseInt(cleanValue(raw).replace(/[,_\s]/g, ""), 10);
  if (!Number.isFinite(parsed)) return DEFAULT_MAX_TOKENS;
  return Math.min(Math.max(parsed, MIN_MAX_TOKENS), MAX_MAX_TOKENS);
}

function stripBearerPrefix(key: string): string {
  return key.replace(/^bearer\s+/i, "");
}

export function readBanksyConfig(): BanksyConfig {
  return {
    litellmBaseUrl: normalizeLiteLlmUrl(requireValue("LITELLM_URL")),
    litellmApiKey: stripBearerPrefix(requireValue("LITELLM_API_KEY")),
    litellmModel: requireValue("LITELLM_MODEL"),
    maxTokens: parseMaxTokens(process.env.LITELLM_MAX_TOKENS),
    mcpUrl: normalizeMcpUrl(requireValue("TS_MCP_URL")),
    thoughtspotHost: parseUrl(
      "NEXT_PUBLIC_THOUGHTSPOT_HOST",
      requireValue("NEXT_PUBLIC_THOUGHTSPOT_HOST"),
    ).host,
  };
}
