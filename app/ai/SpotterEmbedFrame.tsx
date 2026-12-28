"use client";

import {
  HostEvent,
  type SpotterSidebarViewConfig,
  SpotterExperienceVersion,
} from "@thoughtspot/visual-embed-sdk";
import { SpotterEmbed, useEmbedRef } from "@thoughtspot/visual-embed-sdk/react";
import { useCallback, useEffect, useState } from "react";
import {
  initThoughtSpot,
  supportsSpotter202611,
} from "@/app/components/thoughtspot/thoughtspot-sdk";
import EmbedMessage from "../analytics/[liveboardId]/EmbedMessage";

// Each question is written against real columns of the Banking model.
const STARTER_PROMPTS = [
  "Current checking balance by customer region",
  "Average customer credit score by customer income group",
  "Number of customers by product",
  "Checking growth (%) and savings growth (%) by statement date",
  "Current savings balance by customer age group",
  "Current mortgage loan balance (monthly) by customer state",
] as const;

// Module constants keep the embed's props referentially stable, so a render
// never rebuilds the iframe.
const SIDEBAR_CONFIG: SpotterSidebarViewConfig = {
  enablePastConversationsSidebar: true,
  spotterSidebarDefaultExpanded: false,
  spotterSidebarTitle: "Chat history",
  spotterNewChatButtonTitle: "New conversation",
};
const EMBED_STYLE = { height: "100%" } as const;
const EMBED_CLASS = "h-full w-full";

type InitState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; useSpotter202611: boolean };

type Props = { worksheetId: string; username: string };

export default function SpotterEmbedFrame({ worksheetId, username }: Props) {
  const [state, setState] = useState<InitState>({ status: "loading" });
  const embedRef = useEmbedRef<typeof SpotterEmbed>();

  // The embed is rendered only after the shared init promise has resolved, so
  // init() has always been called before a SpotterEmbed mounts.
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

  const askQuestion = useCallback(
    (query: string) => {
      embedRef.current
        ?.trigger(HostEvent.SpotterSearch, { query, executeSearch: true })
        .catch((error: unknown) => {
          console.warn(
            "[spotter-prompt]",
            error instanceof Error ? error.message : "Unknown error",
          );
        });
    },
    [embedRef],
  );

  if (state.status === "loading") {
    return <EmbedMessage>Loading Bankalytics AI…</EmbedMessage>;
  }
  if (state.status === "error") {
    return <EmbedMessage tone="error">{state.message}</EmbedMessage>;
  }

  return (
    <>
      <ul
        aria-label="Starter questions"
        className="flex shrink-0 flex-wrap gap-2 border-b border-slate-200 bg-white px-4 py-3 sm:px-6"
      >
        {STARTER_PROMPTS.map((prompt) => (
          <li key={prompt}>
            <button
              type="button"
              onClick={() => askQuestion(prompt)}
              className="cursor-pointer rounded-full border border-slate-200 bg-surface px-3.5 py-1.5 text-sm text-ink transition hover:border-brand-500 hover:bg-brand-50"
            >
              {prompt}
            </button>
          </li>
        ))}
      </ul>
      <div className="relative min-h-0 w-full flex-1">
        {/* updatedSpotterChatPrompt is what turns on Spotter 3, so it is always
            set. spotterExperienceVersion is added only on 26.11+ instances,
            because older instances redirect to the home page when given it. */}
        <SpotterEmbed
          ref={embedRef}
          worksheetId={worksheetId}
          disableSourceSelection={true}
          hideSampleQuestions={true}
          updatedSpotterChatPrompt={true}
          spotterSidebarConfig={SIDEBAR_CONFIG}
          spotterExperienceVersion={
            state.useSpotter202611
              ? SpotterExperienceVersion.SPOTTER_2026_11
              : undefined
          }
          className={EMBED_CLASS}
          style={EMBED_STYLE}
        />
      </div>
    </>
  );
}
