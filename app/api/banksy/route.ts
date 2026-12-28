import { BanksyStageError, runBanksy } from "@/lib/banksy/agent";
import {
  MAX_REQUEST_BYTES,
  type BanksyEvent,
  type TranscriptMessage,
} from "@/lib/banksy/protocol";
import { parseTranscript } from "@/lib/banksy/validate";
import { clientKey, createRateLimiter } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request-guards";

const REQUESTS_PER_MINUTE = 10;
const ONE_MINUTE_MS = 60_000;
const GENERIC_ERROR = "Something went wrong. Please try again.";

const rateLimit = createRateLimiter(REQUESTS_PER_MINUTE, ONE_MINUTE_MS);

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(status: number, error: string, headers: HeadersInit = {}) {
  return Response.json({ error }, { status, headers: { ...NO_STORE, ...headers } });
}

/**
 * Banksy agent loop. Takes the whole transcript from the browser and streams
 * newline-delimited JSON events (see lib/banksy/protocol.ts) while the model
 * and the ThoughtSpot tools work. Only same-origin requests are accepted.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return errorResponse(403, "Forbidden");
  }

  const { allowed, retryAfterSeconds } = rateLimit(clientKey(request));
  if (!allowed) {
    return errorResponse(429, "Too many requests", {
      "Retry-After": String(retryAfterSeconds),
    });
  }

  const raw = await request.text();
  if (raw.length > MAX_REQUEST_BYTES) {
    return errorResponse(413, "Conversation too large");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return errorResponse(400, "Invalid request");
  }
  const history = parseTranscript(body);
  if (!history) {
    return errorResponse(400, "Invalid request");
  }

  const encoder = new TextEncoder();
  const cancelled = new AbortController();
  const signal = AbortSignal.any([request.signal, cancelled.signal]);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (event: BanksyEvent) => {
        if (!open) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      const appended: TranscriptMessage[] = [];

      let failure: string | undefined;
      try {
        await runBanksy({ history, appended, emit, signal });
      } catch (error) {
        if (!signal.aborted) {
          failure = error instanceof BanksyStageError ? error.message : GENERIC_ERROR;
        }
      }

      emit({ type: "transcript", messages: appended });
      if (failure) emit({ type: "error", message: failure });
      emit({ type: "done" });
      open = false;
      controller.close();
    },
    cancel() {
      cancelled.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
