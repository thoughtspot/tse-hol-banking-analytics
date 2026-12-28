"use client";

import { Action, SpotterExperienceVersion } from "@thoughtspot/visual-embed-sdk";
import { LiveboardEmbed } from "@thoughtspot/visual-embed-sdk/react";
import { useEffect, useState } from "react";
import {
  initThoughtSpot,
  supportsSpotter202611,
} from "@/app/components/thoughtspot/thoughtspot-sdk";
import EmbedMessage from "./EmbedMessage";

// Explore is hidden. Spotter's per-visualization actions (Action.AskAi,
// Action.SpotIQAnalyze, Action.SpotterViz) are left visible, which surfaces
// Spotter's analysis on each visualization in place of Explore.
const HIDDEN_ACTIONS: Action[] = [Action.Explore];
const EMBED_STYLE = { height: "100%" } as const;
const EMBED_CLASS = "h-full w-full";

type InitState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; useSpotter202611: boolean };

type Props = { liveboardId: string; username: string };

export default function LiveboardEmbedFrame({ liveboardId, username }: Props) {
  const [state, setState] = useState<InitState>({ status: "loading" });

  // The embed is rendered only after the shared init promise has resolved, so
  // init() has always been called before a LiveboardEmbed mounts.
  useEffect(() => {
    let cancelled = false;
    initThoughtSpot(username)
      .then(() => supportsSpotter202611())
      .then((useSpotter202611) => {
        if (!cancelled) setState({ status: "ready", useSpotter202611 });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "ThoughtSpot could not be loaded.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  if (state.status === "loading") {
    return <EmbedMessage>Loading liveboard…</EmbedMessage>;
  }
  if (state.status === "error") {
    return <EmbedMessage tone="error">{state.message}</EmbedMessage>;
  }

  return (
    <div className="relative min-h-0 w-full flex-1">
      {/* updatedSpotterChatPrompt is what turns on Spotter 3, so it is always
          set. spotterExperienceVersion is added only on 26.11+ instances,
          because older instances redirect to the home page when given it. */}
      <LiveboardEmbed
        liveboardId={liveboardId}
        hiddenActions={HIDDEN_ACTIONS}
        updatedSpotterChatPrompt={true}
        spotterExperienceVersion={
          state.useSpotter202611
            ? SpotterExperienceVersion.SPOTTER_2026_11
            : undefined
        }
        className={EMBED_CLASS}
        style={EMBED_STYLE}
      />
    </div>
  );
}
