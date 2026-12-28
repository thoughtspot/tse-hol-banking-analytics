"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { sortObjects } from "tse-data-classes";
import {
  formatDateBucket,
  MAX_ROWS,
  type TableModel,
} from "@/lib/thoughtspot/table-data";

export type TableDialogState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; table: TableModel };

type Props = { state: TableDialogState; onClose: () => void };
type Sort = { column: string; direction: "asc" | "desc" };

const TITLE_ID = "view-as-table-title";

function SortableTable({ table }: { table: TableModel }) {
  const [sort, setSort] = useState<Sort | null>(null);
  const dates = useMemo(() => new Set(table.dateColumns), [table.dateColumns]);
  const numbers = useMemo(() => new Set(table.numericColumns), [table.numericColumns]);

  const rows = useMemo(() => {
    const copy = [...table.rows];
    return sort ? sortObjects(copy, sort.column, sort.direction) : copy;
  }, [table.rows, sort]);

  const toggleSort = (column: string) =>
    setSort((current) =>
      current?.column === column
        ? { column, direction: current.direction === "asc" ? "desc" : "asc" }
        : { column, direction: "asc" },
    );

  return (
    <>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 bg-white">
            <tr>
              {table.columns.map((column) => {
                const active = sort?.column === column;
                return (
                  <th
                    key={column}
                    scope="col"
                    aria-sort={
                      active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"
                    }
                    className={`border-b border-gray-300 p-0 font-semibold ${
                      numbers.has(column) ? "text-right" : "text-left"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(column)}
                      className="w-full cursor-pointer px-3 py-2 font-semibold hover:bg-gray-100"
                    >
                      {column}
                      {active ? (sort.direction === "asc" ? " ▲" : " ▼") : ""}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="odd:bg-gray-50">
                {table.columns.map((column) => {
                  const value = row[column];
                  const text =
                    value === null
                      ? ""
                      : typeof value === "number" && dates.has(column)
                        ? formatDateBucket(value)
                        : String(value);
                  return (
                    <td
                      key={column}
                      className={`border-b border-gray-200 px-3 py-1.5 ${
                        numbers.has(column) ? "text-right tabular-nums" : "text-left"
                      }`}
                    >
                      {text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.truncated ? (
        <p className="border-t border-gray-200 px-4 py-2 text-xs text-gray-600">
          First {MAX_ROWS} rows
        </p>
      ) : null}
    </>
  );
}

/**
 * A modal <dialog> opened with showModal() as soon as it mounts. Escape (the
 * native cancel) and a click on the backdrop close it.
 */
export default function TableDialog({ state, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={TITLE_ID}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) ref.current?.close();
      }}
      className="m-auto h-[80dvh] w-[min(64rem,92vw)] overflow-hidden rounded-lg p-0 shadow-xl backdrop:bg-black/50"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <h2 id={TITLE_ID} className="text-base font-semibold">
            View as table
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={() => ref.current?.close()}
            className="cursor-pointer rounded px-2 text-2xl leading-none hover:bg-gray-100"
          >
            ×
          </button>
        </div>
        {state.status === "loading" ? (
          <p role="status" className="p-6 text-sm text-gray-600">
            Loading data…
          </p>
        ) : state.status === "error" ? (
          <p role="alert" className="p-6 text-sm text-red-700">
            {state.message}
          </p>
        ) : (
          <SortableTable table={state.table} />
        )}
      </div>
    </dialog>
  );
}
