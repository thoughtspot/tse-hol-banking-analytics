import type { Metadata } from "next";
import { Suspense } from "react";
import PageHeader from "../components/PageHeader";
import { SparkleIcon } from "../components/icons";
import { findModelIdByName } from "@/lib/thoughtspot/models";
import EmbedMessage from "../analytics/[liveboardId]/EmbedMessage";
import SpotterView from "./SpotterView";

export const metadata: Metadata = {
  title: "Bankalytics AI",
};

const MODEL_NAME = "Banking";

// The header is sticky and 6rem tall (32px notice bar + 64px nav), so the page
// takes the rest of the viewport. The height chain, from here down, is page
// wrapper -> embed container (flex-1, min-h-0) -> embed (height: 100%).
const PAGE_CLASS = "flex h-[calc(100dvh-6rem)] min-h-0 w-full flex-col";

async function SpotterContent() {
  let worksheetId: string | null = null;
  try {
    worksheetId = await findModelIdByName(MODEL_NAME);
  } catch (error) {
    console.error(
      "[ai-page]",
      error instanceof Error ? error.message : "Unknown error",
    );
    return (
      <EmbedMessage tone="error">
        The banking data could not be loaded. Please try again.
      </EmbedMessage>
    );
  }
  if (!worksheetId) {
    return (
      <EmbedMessage tone="error">
        The {MODEL_NAME} model was not found.
      </EmbedMessage>
    );
  }
  // process.env.TS_USERNAME is not available in the browser, so it is passed
  // down as a prop, the same way layout.tsx does for ThoughtSpotInit.
  return (
    <SpotterView
      worksheetId={worksheetId}
      username={process.env.TS_USERNAME ?? ""}
    />
  );
}

export default function BankalyticsAiPage() {
  return (
    <div className={PAGE_CLASS}>
      <PageHeader
        eyebrow="Conversational analytics"
        title="Bankalytics AI"
        description="Ask about customers, balances, products, and growth in the Banking model, and get answers with charts."
        icon={<SparkleIcon className="size-7" />}
      />
      <Suspense fallback={<EmbedMessage>Loading Bankalytics AI…</EmbedMessage>}>
        <SpotterContent />
      </Suspense>
    </div>
  );
}
