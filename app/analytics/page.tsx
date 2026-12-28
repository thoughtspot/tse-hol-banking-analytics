import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import PageHeader from "../components/PageHeader";
import { ChartIcon } from "../components/icons";
import {
  listLiveboards,
  type LiveboardSummary,
} from "@/lib/thoughtspot/liveboards";

export const metadata: Metadata = {
  title: "Analytics",
};

const SKELETON_TILE_COUNT = 6;
const MODIFIED_FORMAT = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function formatModified(modified: number | null): string {
  return modified === null ? "Unknown" : `${MODIFIED_FORMAT.format(modified)} UTC`;
}

function TileGridSkeleton() {
  return (
    <ul aria-hidden="true" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: SKELETON_TILE_COUNT }, (_, index) => (
        <li
          key={index}
          className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white"
        />
      ))}
    </ul>
  );
}

function Notice({ children }: { children: string }) {
  return (
    <p
      role="status"
      className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-muted"
    >
      {children}
    </p>
  );
}

function LiveboardTile({ liveboard }: { liveboard: LiveboardSummary }) {
  return (
    <li>
      <Link
        href={`/analytics/${liveboard.id}`}
        className="group flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-brand-500 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 active:translate-y-0 active:scale-[0.99] active:shadow-sm"
      >
        <h2 className="font-semibold group-hover:text-brand-600">
          {liveboard.name}
        </h2>
        <p className="mt-2 line-clamp-3 flex-1 text-sm text-muted">
          {liveboard.description || "No description."}
        </p>
        <dl className="mt-5 space-y-1 border-t border-slate-100 pt-4 text-xs text-muted">
          <div className="flex justify-between gap-3">
            <dt>Author</dt>
            <dd className="truncate font-medium text-slate-700">
              {liveboard.author}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt>Last updated</dt>
            <dd className="font-medium text-slate-700">
              {formatModified(liveboard.modified)}
            </dd>
          </div>
        </dl>
      </Link>
    </li>
  );
}

async function LiveboardTiles() {
  let liveboards: LiveboardSummary[];
  try {
    liveboards = await listLiveboards();
  } catch (error) {
    console.error(
      "[analytics] listing liveboards failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return <Notice>Liveboards could not be loaded. Please try again later.</Notice>;
  }

  if (liveboards.length === 0) {
    return <Notice>No liveboards are available to you yet.</Notice>;
  }
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {liveboards.map((liveboard) => (
        <LiveboardTile key={liveboard.id} liveboard={liveboard} />
      ))}
    </ul>
  );
}

export default function AnalyticsPage() {
  return (
    <>
      <PageHeader
        eyebrow="Dashboards"
        title="Analytics"
        description="Explore curated dashboards across cards, deposits, lending, and customers."
        icon={<ChartIcon className="size-7" />}
      />
      <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
        <Suspense fallback={<TileGridSkeleton />}>
          <LiveboardTiles />
        </Suspense>
      </section>
    </>
  );
}
