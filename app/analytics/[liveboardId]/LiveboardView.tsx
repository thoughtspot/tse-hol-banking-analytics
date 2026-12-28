"use client";

import dynamic from "next/dynamic";
import EmbedMessage from "./EmbedMessage";

// The SDK touches `window`, so the embed is only ever loaded in the browser.
const LiveboardEmbedFrame = dynamic(() => import("./LiveboardEmbedFrame"), {
  ssr: false,
  loading: () => <EmbedMessage>Loading liveboard…</EmbedMessage>,
});

export default function LiveboardView({
  liveboardId,
  username,
}: {
  liveboardId: string;
  username: string;
}) {
  return <LiveboardEmbedFrame liveboardId={liveboardId} username={username} />;
}
