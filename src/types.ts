// Shared by the browser app and the board API.

export type ChartType =
  | "bar"
  | "bar-horizontal"
  | "bar-stacked"
  | "line"
  | "area"
  | "area-stacked"
  | "scatter"
  | "pie"
  | "table";

export type Aggregate = "sum" | "avg" | "min" | "max" | "count" | "first";

// How a widget draws its data. Every field is optional: what is missing is inferred from the data.
export interface ChartConfig {
  /** Which table inside the result to draw, as datasets.ts names it, such as "byRegion" or "quarters[].items". */
  path?: string;
  chart?: ChartType;
  /** The column on the category (x) axis. */
  x?: string;
  /** The measure columns on the value axis. */
  y?: string[];
  /** A column whose values split the measure into one series each, such as region. */
  series?: string;
  aggregate?: Aggregate;
  sort?: "none" | "x-asc" | "x-desc" | "value-asc" | "value-desc";
  /** Colors by series name. A series without one takes its slot in the categorical palette. */
  colors?: Record<string, string>;
  /** Category values (x) that are highlighted; every other mark is dimmed. */
  highlight?: string[];
  legend?: boolean;
  labels?: boolean;
  smooth?: boolean;
  /** Keep the value axis at zero. Off lets a line chart zoom into a narrow range. */
  zeroBased?: boolean;
  /** A custom widget from widgets/<renderer>.tsx draws the widget instead of the built-in chart. */
  renderer?: string;
  /** The custom widget's own settings, as JSON. */
  props?: Record<string, unknown>;
}

export interface Provenance {
  runId?: string;
  script?: string;
  warnings?: string[];
  statements?: { ref: string; source?: string; statement?: string; rows?: number }[];
  sources?: string[];
}

export interface Widget {
  id: string;
  title: string;
  question?: string;
  createdAt: string;
  /** When nf-canvas update last replaced the result. */
  updatedAt?: string;
  result: unknown;
  provenance: Provenance;
  config: ChartConfig;
  position: { x: number; y: number };
  size: { width: number; height: number };
}

export interface Board {
  version: 1;
  widgets: Widget[];
}

/** What a push sends to POST /api/widgets. */
export interface PushPayload {
  title?: string;
  question?: string;
  /** The whole nf envelope, as nf run or nf runs show prints it. */
  envelope?: unknown;
  /** A bare result, when there is no envelope. */
  result?: unknown;
  hint?: ChartConfig;
}
