import type { ReactNode } from "react";

/**
 * A visible message that fills the embed area, so the area is never an empty
 * box while loading or after a failure.
 */
export default function EmbedMessage({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "error";
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex min-h-0 w-full flex-1 items-center justify-center p-6 text-center text-sm ${
        tone === "error" ? "bg-red-50 text-red-800" : "bg-surface text-muted"
      }`}
    >
      {children}
    </div>
  );
}
