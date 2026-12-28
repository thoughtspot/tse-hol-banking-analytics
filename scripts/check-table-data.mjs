// Run with: npm run check:table-data (Node 22.18+ strips the TypeScript types).
import assert from "node:assert/strict";
import {
  FETCH_ROWS,
  fromActionPayload,
  fromAnswerFetch,
  fromUnknown,
  MAX_ROWS,
} from "../lib/thoughtspot/table-data.ts";

const col = (id, name) => ({ column: { id, name, dataType: "VARCHAR" } });
const series = (columnId, dataValue) => ({ columnId, dataValue });

const embedAnswerData = {
  columns: [col("c1", "Region"), col("c2", "Amount")],
  data: [{ columnDataLite: [series("c1", ["East", "West"]), series("c2", [10, 20])] }],
};

// Silence the package's own console output; the checks assert on results.
console.warn = () => {};
console.error = () => {};

// columnar, wrapped under data
{
  const t = fromActionPayload({ data: { embedAnswerData } });
  assert.deepEqual(t?.columns, ["Region", "Amount"]);
  assert.deepEqual(t?.rows, [
    { Region: "East", Amount: 10 },
    { Region: "West", Amount: 20 },
  ]);
  assert.deepEqual(t?.numericColumns, ["Amount"]);
  assert.equal(t?.truncated, false);
}

// columnar, unwrapped at the root
{
  const t = fromActionPayload({ embedAnswerData });
  assert.equal(t?.rows.length, 2);
}

// more column entries than data series: the hidden column is not a data column
{
  const hidden = {
    columns: [col("c1", "Region"), col("c3", "Hidden"), col("c2", "Amount")],
    data: embedAnswerData.data,
  };
  const t = fromActionPayload({ embedAnswerData: hidden });
  assert.ok(t, "payload with a hidden column is usable");
  assert.ok(t.rows.every((r) => r.Region !== undefined && r.Amount !== undefined));
  assert.equal(t.rows.length, 2);
}

// row arrays (answerService.fetchData shape)
{
  const rows = Array.from({ length: FETCH_ROWS }, (_, i) => [`R${i}`, i]);
  const t = fromAnswerFetch({ contents: [{ column_names: ["Name", "N"], data_rows: rows }] });
  // 101-row cap: 101 requested, 100 shown, truncated flagged
  assert.equal(t?.rows.length, MAX_ROWS);
  assert.equal(t?.truncated, true);
  assert.deepEqual(t?.rows[0], { Name: "R0", N: 0 });

  const exact = fromAnswerFetch({
    contents: [{ column_names: ["Name"], data_rows: rows.slice(0, MAX_ROWS).map((r) => [r[0]]) }],
  });
  assert.equal(exact?.rows.length, MAX_ROWS);
  assert.equal(exact?.truncated, false);
}

// date buckets are read as epoch seconds; empty values become null
{
  const t = fromAnswerFetch({
    contents: [{ column_names: ["Day", "Note"], data_rows: [[{ v: { s: 1704067200 } }, ""]] }],
  });
  assert.deepEqual(t?.dateColumns, ["Day"]);
  assert.equal(t?.rows[0].Day, 1704067200);
  assert.equal(t?.rows[0].Note, null);
}

// unknown shapes are rejected, not shown as an empty table
{
  assert.equal(fromUnknown({ nothing: "useful" }), null);
  assert.equal(fromUnknown("text"), null);
  assert.equal(fromActionPayload({ data: {} }), null);
  assert.equal(fromAnswerFetch({ contents: [] }), null);
  assert.equal(fromUnknown({ contents: [{ column_names: ["A"], data_rows: [[1]] }] })?.rows.length, 1);
}

console.log("table-data: all checks passed");
