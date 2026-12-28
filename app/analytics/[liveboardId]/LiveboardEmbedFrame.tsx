"use client";

import {
  Action,
  type AnswerService,
  type CustomAction,
  CustomActionsPosition,
  CustomActionTarget,
  type MessagePayload,
  SpotterExperienceVersion,
} from "@thoughtspot/visual-embed-sdk";
import { LiveboardEmbed } from "@thoughtspot/visual-embed-sdk/react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  initThoughtSpot,
  supportsSpotter202611,
} from "@/app/components/thoughtspot/thoughtspot-sdk";
import { isGuid } from "@/lib/thoughtspot/guid";
import {
  FETCH_ROWS,
  fromActionPayload,
  fromAnswerFetch,
  fromLiveboardResponse,
  type TableModel,
} from "@/lib/thoughtspot/table-data";
import EmbedMessage from "./EmbedMessage";
import TableDialog, { type TableDialogState } from "./TableDialog";

// Explore is hidden. Spotter's per-visualization actions (Action.AskAi,
// Action.SpotIQAnalyze, Action.SpotterViz) are left visible, which surfaces
// Spotter's analysis on each visualization in place of Explore. TML is hidden.
// Both lists are module constants so the embed is never rebuilt by a render.
const HIDDEN_ACTIONS: Action[] = [
  Action.Explore,
  Action.TML,
  Action.ExportTML,
  Action.ImportTML,
  Action.UpdateTML,
  Action.EditTML,
];

const VIEW_AS_TABLE_ID = "view-as-table";
// No scoping keys, so the action appears on every visualization. The SDK
// accepts MENU for a VIZ target and allows only name, id, position, target,
// metadataIds, orgIds, groupIds, dataModelIds and menuIndex; ids are unique.
const CUSTOM_ACTIONS: CustomAction[] = [
  {
    id: VIEW_AS_TABLE_ID,
    name: "View as table",
    position: CustomActionsPosition.MENU,
    target: CustomActionTarget.VIZ,
  },
];

const LIVEBOARD_DATA_ROUTE = "/api/thoughtspot/liveboard-data";
const NO_DATA_MESSAGE = "No data is available for this visualization.";
const LOAD_FAILED_MESSAGE = "The data could not be loaded. Please try again.";
const FATAL_ERROR_CODES: ReadonlySet<string> = new Set(["INIT_ERROR", "LOGIN_FAILED"]);

/** The SDK attaches answerService to the callback payload. */
type CustomActionPayload = MessagePayload & { answerService?: AnswerService };

function readVizId(payload: CustomActionPayload): string | null {
  const vizId: unknown = payload.data?.vizId;
  return typeof vizId === "string" && isGuid(vizId) ? vizId : null;
}

function errorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    return String((error as { code: unknown }).code);
  }
  return "";
}

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null && "message" in error) {
    const { message } = error as { message: unknown };
    return Array.isArray(message) ? message.join("; ") : String(message);
  }
  return "Unknown embed error";
}

/**
 * Resolves the table for a clicked action. Sources are tried in order, and the
 * first usable one wins: the action's embedAnswerData, answerService.fetchData,
 * then (only with a GUID vizId) the REST route.
 */
async function loadTable(
  payload: CustomActionPayload,
  liveboardId: string,
  signal: AbortSignal,
): Promise<TableModel | null> {
  const fromEvent = fromActionPayload(payload);
  if (fromEvent) return fromEvent;

  if (payload.answerService) {
    try {
      const fetched = fromAnswerFetch(await payload.answerService.fetchData(0, FETCH_ROWS));
      if (fetched) return fetched;
    } catch (error) {
      console.warn("[view-as-table] answerService.fetchData failed", errorText(error));
    }
  }

  const vizId = readVizId(payload);
  if (!vizId) return null;
  const params = new URLSearchParams({ liveboardId, vizId });
  const response = await fetch(`${LIVEBOARD_DATA_ROUTE}?${params}`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error(`Data request failed: ${response.status}`);
  return fromLiveboardResponse(await response.json(), vizId);
}
const EMBED_STYLE = { height: "100%" } as const;
const EMBED_CLASS = "h-full w-full";

type InitState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; useSpotter202611: boolean };

type Props = { liveboardId: string; username: string };

export default function LiveboardEmbedFrame({ liveboardId, username }: Props) {
  const [state, setState] = useState<InitState>({ status: "loading" });
  const [dialog, setDialog] = useState<TableDialogState | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const handleCustomAction = useCallback(
    async (payload: CustomActionPayload) => {
      if (payload.data?.id !== VIEW_AS_TABLE_ID) return;

      requestRef.current?.abort();
      const request = new AbortController();
      requestRef.current = request;
      setDialog({ status: "loading" });

      try {
        const table = await loadTable(payload, liveboardId, request.signal);
        if (request.signal.aborted) return;
        setDialog(
          table
            ? { status: "ready", table }
            : { status: "error", message: NO_DATA_MESSAGE },
        );
      } catch (error) {
        if (request.signal.aborted) return;
        console.warn("[view-as-table] load failed", errorText(error));
        setDialog({ status: "error", message: LOAD_FAILED_MESSAGE });
      }
    },
    [liveboardId],
  );

  const handleCloseDialog = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    setDialog(null);
  }, []);

  // Only logs: the embed is never destroyed from here.
  const handleError = useCallback((error: unknown) => {
    const code = errorCode(error);
    const log = FATAL_ERROR_CODES.has(code) ? console.error : console.warn;
    log("[liveboard-embed]", code, errorText(error));
  }, []);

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
        customActions={CUSTOM_ACTIONS}
        onCustomAction={handleCustomAction}
        onError={handleError}
        updatedSpotterChatPrompt={true}
        enableLiveboardDataCache={true}
        spotterExperienceVersion={
          state.useSpotter202611
            ? SpotterExperienceVersion.SPOTTER_2026_11
            : undefined
        }
        className={EMBED_CLASS}
        style={EMBED_STYLE}
      />
      {dialog ? <TableDialog state={dialog} onClose={handleCloseDialog} /> : null}
    </div>
  );
}
