import "server-only";

import {
  createBearerAuthenticationConfig,
  ThoughtSpotRestApi,
} from "@thoughtspot/rest-api-sdk";
import { isGuid } from "./guid";
import { getThoughtSpotToken } from "./token-service";

const SEARCH_PAGE_SIZE = 50;

/**
 * Finds a model (worksheet) by its exact name and returns its GUID, or null
 * when the configured lab user can see no model with that name. Runs as that
 * user, so ThoughtSpot applies its own sharing.
 */
export async function findModelIdByName(name: string): Promise<string | null> {
  const { token, thoughtspotUrl } = await getThoughtSpotToken();
  const client = new ThoughtSpotRestApi(
    createBearerAuthenticationConfig(thoughtspotUrl, async () => token),
  );

  // name_pattern is a case-insensitive substring match, so the exact name is
  // enforced here.
  const matches = await client.searchMetadata({
    metadata: [{ type: "LOGICAL_TABLE", name_pattern: name }],
    record_size: SEARCH_PAGE_SIZE,
  });
  const exact = matches.find(
    (item) => item.metadata_name === name && isGuid(item.metadata_id ?? ""),
  );
  return exact?.metadata_id ?? null;
}
