import { clientKey, createRateLimiter } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request-guards";
import { isGuid } from "@/lib/thoughtspot/guid";
import { fetchVizData } from "@/lib/thoughtspot/liveboard-data";
import { FETCH_ROWS } from "@/lib/thoughtspot/table-data";

const REQUESTS_PER_MINUTE = 20;
const ONE_MINUTE_MS = 60_000;

const rateLimit = createRateLimiter(REQUESTS_PER_MINUTE, ONE_MINUTE_MS);

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(status: number, error: string, headers: HeadersInit = {}) {
  return Response.json({ error }, { status, headers: { ...NO_STORE, ...headers } });
}

/**
 * Returns one visualization's data (first FETCH_ROWS rows) for the "View as
 * table" action. Only same-origin browser requests from this app are accepted.
 */
export async function GET(request: Request) {
  if (!isSameOrigin(request)) {
    return errorResponse(403, "Forbidden");
  }

  const { allowed, retryAfterSeconds } = rateLimit(clientKey(request));
  if (!allowed) {
    return errorResponse(429, "Too many requests", {
      "Retry-After": String(retryAfterSeconds),
    });
  }

  const { searchParams } = new URL(request.url);
  const liveboardId = searchParams.get("liveboardId") ?? "";
  const vizId = searchParams.get("vizId") ?? "";
  if (!isGuid(liveboardId) || !isGuid(vizId)) {
    return errorResponse(400, "Invalid request");
  }

  try {
    const data = await fetchVizData(liveboardId, vizId, FETCH_ROWS);
    return Response.json(data, { headers: NO_STORE });
  } catch (error) {
    console.error(
      "[liveboard-data]",
      error instanceof Error ? error.name : "Unknown error",
    );
    return errorResponse(502, "Unable to load the data");
  }
}
