import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isGuid } from "@/lib/thoughtspot/guid";
import EmbedMessage from "./EmbedMessage";
import LiveboardView from "./LiveboardView";

export const metadata: Metadata = {
  title: "Liveboard",
};

// The header is sticky and 6rem tall (32px notice bar + 64px nav), so the page
// takes the rest of the viewport. The full height chain, from here down, is
// page wrapper -> embed container (flex-1, min-h-0) -> embed (height: 100%).
const PAGE_CLASS = "flex h-[calc(100dvh-6rem)] min-h-0 w-full flex-col";

async function LiveboardContent({ params }: { params: Promise<{ liveboardId: string }> }) {
  const { liveboardId } = await params;
  if (!isGuid(liveboardId)) notFound();

  // process.env.TS_USERNAME is not available in the browser, so it is passed
  // down as a prop, the same way layout.tsx does for ThoughtSpotInit.
  return (
    <LiveboardView
      liveboardId={liveboardId}
      username={process.env.TS_USERNAME ?? ""}
    />
  );
}

export default function LiveboardPage(props: PageProps<"/analytics/[liveboardId]">) {
  return (
    <div className={PAGE_CLASS}>
      <Suspense fallback={<EmbedMessage>Loading liveboard…</EmbedMessage>}>
        <LiveboardContent params={props.params} />
      </Suspense>
    </div>
  );
}
