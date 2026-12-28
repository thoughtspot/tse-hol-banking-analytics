import "server-only";

import {
  createBearerAuthenticationConfig,
  ThoughtSpotRestApi,
} from "@thoughtspot/rest-api-sdk";
import { isGuid } from "./guid";
import { getThoughtSpotToken } from "./token-service";

const PAGE_SIZE = 100;
const MAX_LIVEBOARDS = 500;

export type LiveboardSummary = {
  /** The liveboard's GUID, used for the route and for the embed. */
  id: string;
  name: string;
  description: string;
  author: string;
  /** Epoch milliseconds of the last modification, if known. */
  modified: number | null;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toSummary(item: {
  metadata_id?: string | null;
  metadata_name?: string | null;
  metadata_header?: unknown;
}): LiveboardSummary | null {
  const id = item.metadata_id ?? "";
  if (!isGuid(id)) return null;
  const header: Record<string, unknown> =
    typeof item.metadata_header === "object" && item.metadata_header !== null
      ? (item.metadata_header as Record<string, unknown>)
      : {};
  const modified = header.modified;
  return {
    id,
    name: text(item.metadata_name) || text(header.name) || "Untitled liveboard",
    description: text(header.description),
    author:
      text(header.authorDisplayName) || text(header.authorName) || "Unknown",
    modified: typeof modified === "number" ? modified : null,
  };
}

/**
 * Lists the liveboards the configured lab user can see, most recently
 * modified first. Runs as that user, so ThoughtSpot applies its own sharing.
 */
export async function listLiveboards(): Promise<LiveboardSummary[]> {
  const { token, thoughtspotUrl } = await getThoughtSpotToken();
  const client = new ThoughtSpotRestApi(
    createBearerAuthenticationConfig(thoughtspotUrl, async () => token),
  );

  const liveboards: LiveboardSummary[] = [];
  for (let offset = 0; offset < MAX_LIVEBOARDS; offset += PAGE_SIZE) {
    const page = await client.searchMetadata({
      metadata: [{ type: "LIVEBOARD" }],
      include_headers: true,
      record_offset: offset,
      record_size: PAGE_SIZE,
      sort_options: { field_name: "MODIFIED", order: "DESC" },
    });
    for (const item of page) {
      const summary = toSummary(item);
      if (summary) liveboards.push(summary);
    }
    if (page.length < PAGE_SIZE) break;
  }
  return liveboards;
}
