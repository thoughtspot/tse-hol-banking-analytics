"use client";

import { useEffect } from "react";
import { initThoughtSpot } from "./thoughtspot-sdk";

/**
 * Starts the Visual Embed SDK for the app. The work lives in the shared
 * `initThoughtSpot` module, which embeds also await, so the order in which
 * effects run does not matter. Tokens are fetched from this app's server,
 * which gets them from the token service, so no credentials reach the browser
 * beyond the short-lived token itself.
 */
export default function ThoughtSpotInit({ username }: { username: string }) {
  useEffect(() => {
    initThoughtSpot(username).catch((error: unknown) => {
      console.error(
        "[thoughtspot-init]",
        error instanceof Error ? error.message : "Unknown error",
      );
    });
  }, [username]);

  return null;
}
