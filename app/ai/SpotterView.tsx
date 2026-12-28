"use client";

import dynamic from "next/dynamic";
import EmbedMessage from "../analytics/[liveboardId]/EmbedMessage";

// The SDK touches `window`, so the embed is only ever loaded in the browser.
const SpotterEmbedFrame = dynamic(() => import("./SpotterEmbedFrame"), {
  ssr: false,
  loading: () => <EmbedMessage>Loading Bankalytics AI…</EmbedMessage>,
});

export default function SpotterView({
  worksheetId,
  username,
}: {
  worksheetId: string;
  username: string;
}) {
  return <SpotterEmbedFrame worksheetId={worksheetId} username={username} />;
}
