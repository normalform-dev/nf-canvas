// Builds an ECharts option from a dataset and a widget's config. The palette and mark specs follow the dataviz
// reference: eight categorical slots in a fixed, validated order; color follows the series name, never its rank;
// thin bars with a 4px rounded end; 2px lines with 8px markers; hairline grid; one value axis.
import type { EChartsOption, SeriesOption } from "echarts";
import type { Aggregate, ChartConfig, ChartType } from "../types";
import { type Dataset, type Row, inferConfig, toNumber } from "./datasets";

export const PALETTE = {
  light: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
  dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
};

export const INK = {
  light: { surface: "#ffffff", text: "#191919", muted: "#666666", grid: "#e7e7e7", axis: "#c2c2c2", other: "#9a9a9a" },
  dark: { surface: "#191919", text: "#efefef", muted: "#9c9c9c", grid: "#303030", axis: "#474747", other: "#6f6f6f" },
};

const MAX_SERIES = 8;
// A bar chart with more categories than this draws only the largest, because the bars and labels cannot fit.
const MAX_BARS = 30;
const KEEP_BARS = 20;
const OTHER = "Other";

export interface ChartModel {
  config: Required<Pick<ChartConfig, "chart" | "aggregate" | "sort">> & ChartConfig & { y: string[] };
  /** The categories the chart draws, in axis order. */
  categories: string[];
  /** Every category in the data, including any a long bar chart leaves out; highlights may name any of them. */
  allCategories: string[];
  series: { key: string; color: string }[];
  option: EChartsOption;
}

export function buildChart(ds: Dataset, cfg: ChartConfig, dark: boolean): ChartModel {
  const inferred = inferConfig(ds);
  const has = (c?: string) => !!c && ds.columns.some((col) => col.name === c);
  const config = {
    ...cfg,
    chart: cfg.chart ?? inferred.chart,
    x: has(cfg.x) ? cfg.x : inferred.x,
    y: (cfg.y ?? inferred.y).filter(has),
    series: cfg.series === "" ? undefined : has(cfg.series) ? cfg.series : cfg.series === undefined ? inferred.series : undefined,
    aggregate: cfg.aggregate ?? "sum",
    sort: cfg.sort ?? "none",
  } as ChartModel["config"];
  // A split by series draws one measure; several measures draw one series each.
  if (config.series && config.y.length > 1) config.y = [config.y[0]];

  const ink = dark ? INK.dark : INK.light;
  const palette = dark ? PALETTE.dark : PALETTE.light;
  const xCol = config.x;
  if (!xCol || config.y.length === 0 || config.chart === "table") {
    return { config, categories: [], allCategories: [], series: [], option: {} };
  }

  // Group raw values by series and category, in the order the rows first show them.
  const categories: string[] = [];
  const allKeys: string[] = [];
  const cells = new Map<string, Map<string, number[]>>();
  const push = (key: string, cat: string, v: number | null) => {
    if (!allKeys.includes(key)) allKeys.push(key);
    let byCat = cells.get(key);
    if (!byCat) cells.set(key, (byCat = new Map()));
    const list = byCat.get(cat) ?? [];
    if (v !== null) list.push(v);
    byCat.set(cat, list);
  };
  for (const r of ds.rows) {
    const cat = label(r[xCol]);
    if (!categories.includes(cat)) categories.push(cat);
    if (config.series) push(label(r[config.series]), cat, toNumber(r[config.y[0]]));
    else for (const m of config.y) push(m, cat, toNumber(r[m]));
  }

  // Past eight series, the smallest fold into Other, because a ninth hue is never generated.
  let keys = allKeys;
  if (config.series && allKeys.length > MAX_SERIES) {
    const total = (k: string) => [...(cells.get(k)?.values() ?? [])].flat().reduce((a, b) => a + Math.abs(b), 0);
    const keep = [...allKeys].sort((a, b) => total(b) - total(a)).slice(0, MAX_SERIES - 1);
    const other = new Map<string, number[]>();
    for (const k of allKeys) {
      if (keep.includes(k)) continue;
      for (const [cat, vs] of cells.get(k) ?? []) other.set(cat, [...(other.get(cat) ?? []), ...vs]);
    }
    cells.set(OTHER, other);
    keys = [...allKeys.filter((k) => keep.includes(k)), OTHER];
  }

  const raw = (key: string, cat: string) => aggregate(cells.get(key)?.get(cat) ?? [], config.aggregate);
  const total = (cat: string) => keys.reduce((a, k) => a + Math.abs(raw(k, cat) ?? 0), 0);
  // Past 30 categories a bar chart draws the 20 largest, in their usual order, and says so under the plot. The rest are
  // not folded into one "Other" bar, because their sum would dwarf every real bar. The table view has every row. Dates
  // are never cut, because a time axis with gaps would misread as a trend.
  const temporalX = ds.columns.find((c) => c.name === xCol)?.kind === "temporal";
  const shown = config.chart.startsWith("bar") && !temporalX && categories.length > MAX_BARS
    ? (() => { const keep = new Set([...categories].sort((a, b) => total(b) - total(a)).slice(0, KEEP_BARS)); return categories.filter((c) => keep.has(c)); })()
    : categories;
  const value = raw;
  const sorted = sortCategories(shown, config.sort, (cat) => keys.reduce((a, k) => a + (value(k, cat) ?? 0), 0));
  const note = shown.length < categories.length ? `Largest ${shown.length} of ${categories.length} shown. The Data tab has every row.` : undefined;
  // The slot is the series' place in the full list, so hiding or folding a series never repaints the others.
  const colorOf = (key: string) =>
    config.colors?.[key] ?? (key === OTHER ? ink.other : palette[allKeys.indexOf(key) % palette.length]);
  const series = keys.map((key) => ({ key, color: colorOf(key) }));
  const highlight = new Set(config.highlight ?? []);
  const dim = (cat: string) => highlight.size > 0 && !highlight.has(cat);

  const option =
    config.chart === "pie"
      ? pieOption(sorted, keys[0], value, config, ink, palette, dim)
      : cartesianOption(sorted, keys, value, config, ink, colorOf, dim, ds, highlight, note);
  const allCategories = shown === categories ? sorted : sortCategories(categories, config.sort, (cat) => keys.reduce((a, k) => a + (value(k, cat) ?? 0), 0));
  return { config, categories: sorted, allCategories, series, option };
}

function cartesianOption(
  cats: string[],
  keys: string[],
  value: (k: string, c: string) => number | null,
  config: ChartModel["config"],
  ink: (typeof INK)["light"],
  colorOf: (k: string) => string,
  dim: (c: string) => boolean,
  ds: Dataset,
  highlight: Set<string>,
  note?: string,
): EChartsOption {
  const t = config.chart as ChartType;
  const horizontal = t === "bar-horizontal";
  const stacked = t === "bar-stacked" || t === "area-stacked";
  const isBar = t.startsWith("bar");
  const isLine = t === "line" || t.startsWith("area");
  const xIsNumeric = t === "scatter" && ds.columns.find((c) => c.name === config.x)?.kind === "number";
  const many = cats.length > 40;

  const seriesOpts: SeriesOption[] = keys.map((key, i) => {
    const color = colorOf(key);
    const data = cats.map((cat) => {
      const v = value(key, cat);
      const point = xIsNumeric ? [Number(cat), v] : v;
      return { value: point, itemStyle: { opacity: dim(cat) ? 0.22 : 1 } } as any;
    });
    const common = { name: key, data, itemStyle: { color }, emphasis: { focus: "series" as const } };
    if (isBar) {
      const top = !stacked || i === keys.length - 1;
      return {
        ...common,
        type: "bar",
        stack: stacked ? "total" : undefined,
        barMaxWidth: 24,
        // Side-by-side bars keep a small gap between them and a wider one between groups, so neither the bars nor
        // their value labels run together. A label that would still collide with another is hidden; the tooltip has it.
        barGap: "18%",
        barCategoryGap: keys.length > 1 && !stacked ? "32%" : "24%",
        labelLayout: { hideOverlap: true },
        itemStyle: {
          color,
          borderRadius: top ? (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]) : 0,
          // A 2px gap in the surface color between stacked segments.
          borderColor: stacked ? ink.surface : undefined,
          borderWidth: stacked ? 1 : 0,
        },
        label: { show: !!config.labels, position: stacked ? "inside" : horizontal ? "right" : "top", distance: 6, fontSize: 11, color: ink.text, formatter: (p: any) => compact(p.value?.value ?? p.value) },
      } as SeriesOption;
    }
    if (t === "scatter") {
      return { ...common, type: "scatter", symbolSize: 10, label: { show: !!config.labels, position: "top", color: ink.text, formatter: (p: any) => compact(Array.isArray(p.value) ? p.value[1] : p.value) } } as SeriesOption;
    }
    return {
      ...common,
      type: "line",
      stack: stacked ? "total" : undefined,
      smooth: !!config.smooth,
      symbol: "circle",
      symbolSize: 8,
      showSymbol: !many,
      lineStyle: { width: 2, color },
      // Overlapping fills of several series stay faint, so the lines read through them.
      areaStyle: t.startsWith("area") ? { opacity: stacked ? 0.85 : keys.length > 1 ? 0.06 : 0.18, color } : undefined,
      label: { show: !!config.labels, position: "top", color: ink.text, formatter: (p: any) => compact(p.value?.value ?? p.value) },
      // A rule at each highlighted category, so a highlight reads on a line as well as on bars.
      markLine: i === 0 && highlight.size > 0 && isLine
        ? {
            silent: true,
            symbol: "none",
            lineStyle: { color: ink.muted, type: "solid", width: 1 },
            label: { color: ink.muted, formatter: "{b}", position: "end" },
            data: cats.filter((c) => highlight.has(c)).map((c) => ({ name: c, xAxis: c })) as any,
          }
        : undefined,
    } as SeriesOption;
  });

  const catAxis = {
    type: xIsNumeric ? ("value" as const) : ("category" as const),
    data: xIsNumeric ? undefined : cats,
    name: config.x,
    nameLocation: "middle" as const,
    nameGap: horizontal ? 72 : 28,
    nameTextStyle: { color: ink.muted },
    axisLine: { lineStyle: { color: ink.axis } },
    axisTick: { show: false },
    axisLabel: { color: ink.muted, hideOverlap: true, formatter: (v: string) => truncate(String(v), 18) },
    boundaryGap: isBar,
    splitLine: { show: false },
  };
  const valAxis = {
    type: "value" as const,
    name: keys.length === 1 && config.series ? config.y[0] : config.y.length === 1 ? config.y[0] : "",
    nameTextStyle: { color: ink.muted },
    scale: isLine && config.zeroBased === false,
    axisLine: { show: false },
    axisLabel: { color: ink.muted, formatter: (v: number) => compact(v) },
    splitLine: { lineStyle: { color: ink.grid, width: 1 } },
  };

  return {
    backgroundColor: "transparent",
    animationDuration: 300,
    textStyle: { fontFamily: "inherit", color: ink.text },
    grid: { left: horizontal ? 96 : 56, right: 24, top: keys.length > 1 && config.legend !== false ? 40 : 24, bottom: note ? 60 : 44, containLabel: false },
    legend: keys.length > 1 && config.legend !== false ? { type: "scroll", top: 4, right: 8, left: 96, icon: isLine ? "path://M0,4 L14,4 L14,6 L0,6 Z" : "roundRect", itemWidth: 14, itemHeight: isLine ? 6 : 10, textStyle: { color: ink.muted } } : { show: false },
    tooltip: {
      trigger: t === "scatter" ? "item" : "axis",
      axisPointer: { type: isLine ? "line" : "shadow", lineStyle: { color: ink.axis } },
      backgroundColor: ink.surface,
      borderColor: ink.grid,
      textStyle: { color: ink.text },
      formatter: (params: any) => tooltipHtml(Array.isArray(params) ? params : [params], ink),
    },
    graphic: note ? [{ type: "text", left: 8, bottom: 4, silent: true, style: { text: note, fill: ink.muted, fontSize: 11 } }] : [],
    xAxis: horizontal ? valAxis : catAxis,
    yAxis: horizontal ? { ...catAxis, inverse: true } : valAxis,
    series: seriesOpts,
  } as EChartsOption;
}

function pieOption(
  cats: string[],
  key: string,
  value: (k: string, c: string) => number | null,
  config: ChartModel["config"],
  ink: (typeof INK)["light"],
  palette: string[],
  dim: (c: string) => boolean,
): EChartsOption {
  // A slice per category; past eight, the smallest fold into Other.
  let slices = cats.map((c) => ({ name: c, value: value(key, c) ?? 0, slot: 0 }));
  if (slices.length > MAX_SERIES) {
    const top = [...slices].sort((a, b) => b.value - a.value).slice(0, MAX_SERIES - 1);
    const rest = slices.filter((s) => !top.includes(s)).reduce((a, s) => a + s.value, 0);
    slices = [...slices.filter((s) => top.includes(s)), { name: OTHER, value: rest, slot: -1 }];
  }
  // Slots go to the kept slices in order, so no two slices share a hue.
  slices.forEach((s, i) => { if (s.slot !== -1) s.slot = i; });
  return {
    backgroundColor: "transparent",
    textStyle: { fontFamily: "inherit", color: ink.text },
    legend: config.legend !== false ? { type: "scroll", orient: "vertical", right: 8, top: "middle", textStyle: { color: ink.muted } } : { show: false },
    tooltip: { trigger: "item", backgroundColor: ink.surface, borderColor: ink.grid, textStyle: { color: ink.text }, formatter: (p: any) => tooltipHtml([p], ink, true) },
    series: [{
      type: "pie",
      name: key,
      radius: ["45%", "72%"],
      center: config.legend !== false ? ["40%", "52%"] : ["50%", "52%"],
      itemStyle: { borderColor: ink.surface, borderWidth: 2, borderRadius: 4 },
      label: { show: !!config.labels, color: ink.text, formatter: (p: any) => `${escapeHtml(p.name)}\n${compact(p.value)}` },
      data: slices.map((s) => ({
        name: s.name,
        value: s.value,
        itemStyle: { color: config.colors?.[s.name] ?? (s.slot < 0 ? ink.other : palette[s.slot % palette.length]), opacity: dim(s.name) ? 0.22 : 1 },
      })),
    }],
  } as EChartsOption;
}

// Values lead and names follow; names come from the data, so they are escaped before they go into HTML.
function tooltipHtml(params: any[], ink: (typeof INK)["light"], pie = false): string {
  if (!params.length) return "";
  const head = escapeHtml(params[0].axisValueLabel ?? params[0].name ?? "");
  const rows = params
    .map((p) => {
      const raw = Array.isArray(p.value) ? p.value[1] : p.value?.value ?? p.value;
      const v = raw === null || raw === undefined ? "–" : full(raw);
      const share = pie && p.percent !== undefined ? ` <span style="color:${ink.muted}">${p.percent}%</span>` : "";
      return `<div style="display:flex;align-items:center;gap:8px;margin-top:4px">
        <span style="display:inline-block;width:12px;height:2px;background:${p.color}"></span>
        <b style="font-variant-numeric:tabular-nums">${v}</b>${share}
        <span style="color:${ink.muted}">${escapeHtml(pie ? "" : p.seriesName)}</span></div>`;
    })
    .join("");
  return `<div style="font-size:12px"><div style="color:${ink.muted}">${head}</div>${rows}</div>`;
}

function aggregate(vs: number[], how: Aggregate): number | null {
  if (how === "count") return vs.length;
  if (!vs.length) return null;
  switch (how) {
    case "avg": return vs.reduce((a, b) => a + b, 0) / vs.length;
    case "min": return Math.min(...vs);
    case "max": return Math.max(...vs);
    case "first": return vs[0];
    default: return vs.reduce((a, b) => a + b, 0);
  }
}

function sortCategories(cats: string[], how: ChartConfig["sort"], total: (c: string) => number) {
  const c = [...cats];
  const cmp = (a: string, b: string) => {
    const na = toNumber(a), nb = toNumber(b);
    return na !== null && nb !== null ? na - nb : a.localeCompare(b, undefined, { numeric: true });
  };
  if (how === "x-asc") c.sort(cmp);
  if (how === "x-desc") c.sort((a, b) => cmp(b, a));
  if (how === "value-asc") c.sort((a, b) => total(a) - total(b));
  if (how === "value-desc") c.sort((a, b) => total(b) - total(a));
  return c;
}

const label = (v: unknown) => (v === null || v === undefined ? "(none)" : String(v));
const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const compactFmt = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const fullFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
export const compact = (v: unknown) => (typeof v === "number" ? compactFmt.format(v) : v === null || v === undefined ? "" : String(v));
export const full = (v: unknown) => (typeof v === "number" ? fullFmt.format(v) : String(v));

export function escapeHtml(s: string) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export type { Row };
