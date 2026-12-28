import "server-only";

import {
  createBearerAuthenticationConfig,
  ThoughtSpotRestApi,
} from "@thoughtspot/rest-api-sdk";
import { getThoughtSpotToken } from "./token-service";

/**
 * Fetches one visualization's data from a liveboard through the REST API,
 * running as the configured lab user so ThoughtSpot applies its own sharing.
 * Returns the raw response; the browser normalizes it with tse-data-classes.
 */
export async function fetchVizData(
  liveboardId: string,
  vizId: string,
  rows: number,
): Promise<unknown> {
  const { token, thoughtspotUrl } = await getThoughtSpotToken();
  const client = new ThoughtSpotRestApi(
    createBearerAuthenticationConfig(thoughtspotUrl, async () => token),
  );
  return client.fetchLiveboardData({
    metadata_identifier: liveboardId,
    visualization_identifiers: [vizId],
    record_offset: 0,
    record_size: rows,
  });
}
