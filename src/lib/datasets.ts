// Finds the tables inside an nf result. A script returns any JSON, so a result can be a list of rows, an object that
// holds several lists, a record of lists keyed by group (such as byRegion), or a list whose rows hold a list each
// (such as quarters[].items). Each table found becomes a Dataset that a widget can draw.

export type Row = Record<string, unknown>;
export type ColumnKind = "number" | "temporal" | "category";

export interface Column {
  name: string;
  kind: ColumnKind;
  /** Distinct values, counted up to 1,000. */
  distinct: number;
}

export interface Dataset {
  path: string;
  label: string;
  rows: Row[];
  columns: Column[];
}

const isPlainObject = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const isRowList = (v: unknown): v is Row[] => Array.isArray(v) && v.length > 0 && v.every(isPlainObject);
const isEmptyList = (v: unknown): v is [] => Array.isArray(v) && v.length === 0;
const isScalar = (v: unknown) => v === null || ["string", "number", "boolean"].includes(typeof v);

// A decimal arrives from nf as a string, such as "1824050.66", so a numeric string counts as a number.
const NUMERIC = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;
const TEMPORAL = /^\d{4}(-(Q[1-4]|\d{2}(-\d{2}([T ][\d:.]+Z?)?)?))?$/;

export function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && NUMERIC.test(v.trim())) return Number(v);
  return null;
}

export function findDatasets(result: unknown): Dataset[] {
  const out: Dataset[] = [];
  walk(result, "", out, 0);
  // An empty list counts as an empty table only when the result has nothing else to show: beside a real table it adds
  // nothing, and beside scalar fields, such as {"total": 3, "items": []}, those fields show as one row, as before.
  const filled = out.filter((d) => d.rows.length > 0);
  if (filled.length) return filled;
  const scalars = isPlainObject(result) && Object.values(result).some((v) => v === null || typeof v !== "object");
  if (out.length && !scalars) return out;
  out.length = 0;
  if (result !== undefined) {
    // A scalar, a list of scalars, or an object of scalars still shows as a table of one column or one row.
    const rows: Row[] = Array.isArray(result)
      ? result.map((value) => ({ value }))
      : isPlainObject(result)
        ? [flattenScalars(result)]
        : [{ value: result }];
    out.push(build("", "result", rows));
  }
  return out;
}

function walk(node: unknown, path: string, out: Dataset[], depth: number) {
  if (depth > 6) return;
  // An empty list is a table with no rows, such as a query that matched nothing, not a value to show as "[]".
  if (isEmptyList(node)) {
    out.push(build(path, path || "result", []));
    return;
  }
  if (isRowList(node)) {
    out.push(build(path, path || "result", node.map(flattenScalars)));
    // A list whose rows each hold a list of rows, such as quarters[].items, also yields the inner lists flattened,
    // with the outer row's scalar fields carried onto each inner row.
    const first = node[0];
    for (const key of Object.keys(first)) {
      if (node.every((r) => isRowList(r[key]) || r[key] == null || (Array.isArray(r[key]) && (r[key] as unknown[]).length === 0))) {
        if (!node.some((r) => isRowList(r[key]))) continue;
        const rows: Row[] = [];
        for (const parent of node) {
          const carried = scalarFields(parent);
          for (const child of (parent[key] as Row[] | undefined) ?? []) rows.push({ ...carried, ...flattenScalars(child) });
        }
        out.push(build(`${path}[].${key}`, `${path || "result"}[].${key}`, rows));
      }
    }
    return;
  }
  if (isPlainObject(node)) {
    const entries = Object.entries(node);
    // A record whose values are all lists of rows, such as byRegion: { North: [...], South: [...] }, becomes one
    // table with the key as a column named "group".
    if (entries.length > 1 && entries.every(([, v]) => isRowList(v) || isEmptyList(v)) && entries.some(([, v]) => isRowList(v))) {
      const rows: Row[] = [];
      for (const [k, list] of entries) for (const r of list as Row[]) rows.push({ group: k, ...flattenScalars(r) });
      out.push(build(path, `${path || "result"} (by key)`, rows));
      return;
    }
    for (const [k, v] of entries) walk(v, path ? `${path}.${k}` : k, out, depth + 1);
  }
}

function scalarFields(r: Row): Row {
  const o: Row = {};
  for (const [k, v] of Object.entries(r)) if (isScalar(v)) o[k] = v;
  return o;
}

// Keeps scalar fields as they are, writes a nested object's scalars as parent.child, and writes any other value as
// JSON, so the table shows everything the script returned.
function flattenScalars(r: Row): Row {
  const o: Row = {};
  for (const [k, v] of Object.entries(r)) {
    if (isScalar(v)) o[k] = v;
    else if (isPlainObject(v) && Object.values(v).every(isScalar)) for (const [k2, v2] of Object.entries(v)) o[`${k}.${k2}`] = v2;
    else o[k] = JSON.stringify(v);
  }
  return o;
}

function build(path: string, label: string, rows: Row[]): Dataset {
  const names: string[] = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!names.includes(k)) names.push(k);
  const columns = names.map((name) => {
    const values = rows.map((r) => r[name]).filter((v) => v !== null && v !== undefined && v !== "");
    const distinct = new Set(values.slice(0, 1000).map(String)).size;
    let kind: ColumnKind = "category";
    if (values.length > 0 && values.every((v) => typeof v === "number" || (typeof v === "string" && NUMERIC.test(v.trim())))) {
      kind = "number";
      // A column of years (2024, 2025) or a column named like a period reads better as time than as a measure.
      if (values.every((v) => /^\d{4}$/.test(String(v))) && /year|yr/i.test(name)) kind = "temporal";
    } else if (values.length > 0 && values.every((v) => typeof v === "string" && TEMPORAL.test(v))) {
      kind = "temporal";
    }
    return { name, kind, distinct };
  });
  return { path, label, rows, columns };
}

// Names that usually identify a row rather than measure it, so they are never picked as a default measure.
const ID_LIKE = /(^|_)(id|rank|year|yr|position)$|^id$/i;
const PREFERRED_X = /quarter|month|date|period|day|week|year|region|group|category|name|sku|status|label|type/i;

/** The dataset a new widget shows first: the largest one that has a measure to draw. */
export function defaultDataset(all: Dataset[]): Dataset | undefined {
  const drawable = all.filter((d) => d.columns.some((c) => c.kind === "number"));
  return [...(drawable.length ? drawable : all)].sort((a, b) => b.rows.length - a.rows.length)[0];
}

/** Picks a chart for a dataset when the widget's config leaves a choice open. */
export function inferConfig(ds: Dataset) {
  const cats = ds.columns.filter((c) => c.kind !== "number");
  const nums = ds.columns.filter((c) => c.kind === "number" && !ID_LIKE.test(c.name));
  const x =
    cats.find((c) => c.kind === "temporal") ??
    cats.find((c) => PREFERRED_X.test(c.name) && c.distinct > 1) ??
    cats.find((c) => c.distinct > 1) ??
    ds.columns[0];
  // A second low-cardinality category, such as region beside quarter, splits the measure into series when the x
  // column repeats, which means the rows are long-form.
  const xRepeats = x ? new Set(ds.rows.map((r) => String(r[x.name]))).size < ds.rows.length : false;
  const series = xRepeats
    ? cats.find((c) => c.name !== x?.name && c.distinct > 1 && c.distinct <= 8)
    : undefined;
  const y = nums.length ? [nums[0].name] : [];
  const chart = !y.length ? "table" : x?.kind === "temporal" ? "line" : "bar";
  return { x: x?.name, y, series: series?.name, chart } as const;
}
