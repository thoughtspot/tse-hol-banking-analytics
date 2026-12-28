/**
 * Thin adapter between ThoughtSpot data payloads and a plain table model.
 *
 * Parsing is done by the tse-data-classes package; this module only
 * (1) picks the right factory for each source, (2) accepts a result only when
 * it is valid and has rows, (3) caps the rows, and (4) reads date buckets.
 * It has no imports other than the package, so a plain node script can load it.
 */
import {
  ActionData,
  AnswerData,
  createDataClass,
  isTabularData,
  isVizCollectionData,
  LiveboardData,
  type TabularData,
} from "tse-data-classes";

/** Rows shown in the table. */
export const MAX_ROWS = 100;
/** Rows requested, so one extra row reveals that more exist. */
export const FETCH_ROWS = MAX_ROWS + 1;

export type TableCell = string | number | null;
export type TableRow = Record<string, TableCell>;

export type TableModel = {
  columns: string[];
  rows: TableRow[];
  /** True when the source had more than MAX_ROWS rows. */
  truncated: boolean;
  /** Columns whose cells are date buckets; the cell values are epoch seconds. */
  dateColumns: string[];
  /** Columns whose non-empty cells are all numbers. */
  numericColumns: string[];
};

/** A date bucket cell as ThoughtSpot sends it: { v: { s: <epoch seconds> } }. */
function dateBucketSeconds(value: unknown): number | null {
  if (typeof value !== "object" || value === null || !("v" in value)) return null;
  const inner = (value as { v: unknown }).v;
  if (typeof inner !== "object" || inner === null || !("s" in inner)) return null;
  const seconds = (inner as { s: unknown }).s;
  const parsed =
    typeof seconds === "string" && seconds.trim() !== "" ? Number(seconds) : seconds;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

type CellRead = { value: TableCell; isDate: boolean };

function readCell(raw: unknown): CellRead {
  const seconds = dateBucketSeconds(raw);
  if (seconds !== null) return { value: seconds, isDate: true };
  if (raw === null || raw === undefined) return { value: null, isDate: false };
  if (typeof raw === "number") {
    return { value: Number.isNaN(raw) ? null : raw, isDate: false };
  }
  if (typeof raw === "string") {
    return { value: raw.trim() === "" ? null : raw, isDate: false };
  }
  if (typeof raw === "boolean") return { value: String(raw), isDate: false };
  return { value: JSON.stringify(raw) ?? null, isDate: false };
}

/** Logs structure only (counts and messages from the package), never values. */
function logProblems(label: string, data: TabularData): void {
  if (data.errors.length > 0) {
    console.warn(`[table-data] ${label}: ${data.errors.length} error(s)`, data.errors);
  }
  if (data.warnings.length > 0) {
    console.warn(`[table-data] ${label}: ${data.warnings.length} warning(s)`, data.warnings);
  }
}

/**
 * Turns one parsed table into the table model, or null when the result is not
 * usable (invalid, or no rows).
 */
export function toTableModel(label: string, data: TabularData | undefined): TableModel | null {
  if (!data) return null;
  logProblems(label, data);
  if (!data.isValid || data.nbrRows <= 0) return null;

  const columns = data.columnNames;
  const dateColumns = new Set<string>();
  const nonNumeric = new Set<string>();
  const seenValue = new Set<string>();

  const rows = data
    .getDataAsObjects()
    .slice(0, MAX_ROWS)
    .map((source) => {
      const row: TableRow = {};
      for (const column of columns) {
        const { value, isDate } = readCell(source[column]);
        row[column] = value;
        if (isDate) dateColumns.add(column);
        if (value !== null) {
          seenValue.add(column);
          if (typeof value !== "number") nonNumeric.add(column);
        }
      }
      return row;
    });

  return {
    columns,
    rows,
    truncated: data.nbrRows > MAX_ROWS,
    dateColumns: columns.filter((c) => dateColumns.has(c)),
    numericColumns: columns.filter(
      (c) => seenValue.has(c) && !nonNumeric.has(c) && !dateColumns.has(c),
    ),
  };
}

/** The data on a custom action payload (embedAnswerData at the root or under data). */
export function fromActionPayload(payload: unknown): TableModel | null {
  if (typeof payload !== "object" || payload === null) return null;
  return toTableModel("action", ActionData.createFromJSON(payload as never));
}

/** The result of payload.answerService.fetchData(offset, size). */
export function fromAnswerFetch(result: unknown): TableModel | null {
  if (typeof result !== "object" || result === null) return null;
  return toTableModel("answer", AnswerData.createFromJSON(result as never));
}

/** The REST fetchLiveboardData response, narrowed to one visualization. */
export function fromLiveboardResponse(response: unknown, vizId: string): TableModel | null {
  if (typeof response !== "object" || response === null) return null;
  const liveboard = LiveboardData.createFromJSON(response as never);
  return toTableModel("liveboard", liveboard.getViz(vizId));
}

/**
 * For a payload whose type is unknown. Unrecognized shapes are rejected
 * (createDataClass throws for them) instead of becoming an empty table. A
 * liveboard collection has no single table, so it is rejected too.
 */
export function fromUnknown(payload: unknown): TableModel | null {
  let data;
  try {
    data = createDataClass(payload);
  } catch {
    console.warn("[table-data] unrecognized payload shape");
    return null;
  }
  if (isVizCollectionData(data) || !isTabularData(data)) {
    console.warn("[table-data] payload is a collection, not a single table");
    return null;
  }
  return toTableModel("unknown", data);
}

const MS_PER_SECOND = 1000;

/** Formats epoch seconds in UTC: a date, plus the time when it is not midnight. */
export function formatDateBucket(epochSeconds: number): string {
  const date = new Date(epochSeconds * MS_PER_SECOND);
  if (Number.isNaN(date.getTime())) return String(epochSeconds);
  const iso = date.toISOString();
  return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : `${iso.slice(0, 16).replace("T", " ")} UTC`;
}
