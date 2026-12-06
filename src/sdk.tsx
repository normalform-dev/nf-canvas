// The SDK for custom widgets. A custom widget is a React component in widgets/<name>.tsx that default-exports
// defineWidget({...}). The canvas passes it the widget's data, its saved props and the theme, and keeps the Data, Raw
// JSON and Source tabs around it. WIDGETS.md documents the contract with examples.
import type { ECharts } from "echarts";
import type { EChartsOption } from "echarts";
import { startChart } from "./lib/echarts";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { INK, PALETTE, compact, escapeHtml, full } from "./lib/chart";
import type { Column, Dataset, Row } from "./lib/datasets";
import { toNumber } from "./lib/datasets";
import type { ChartConfig } from "./types";

export type { Column, Dataset, Row, EChartsOption };
export { compact, escapeHtml, full, toNumber };

/** JSON a widget's props can hold. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type Props = Record<string, Json>;

/** The canvas's colors. Every color is a #rrggbb hex string, so a widget can mix or fade them. */
export interface Theme {
  dark: boolean;
  /** Eight categorical colors in a fixed, colorblind-checked order. Give series colors in this order, never cycled. */
  palette: readonly string[];
  surface: string;
  text: string;
  muted: string;
  grid: string;
  axis: string;
  /** The color for an "Other" bucket. */
  other: string;
}

export interface WidgetProps<P extends Props = Props> {
  widget: {
    id: string;
    title: string;
    description?: string;
    runId?: string;
    script?: string;
    warnings: string[];
  };
  /** The whole result the nf script returned, untouched. */
  result: unknown;
  /** Every table found in the result. */
  datasets: Dataset[];
  /**
   * The table chosen with --path (or in the inspector), else the largest table with a number column. Decimals arrive
   * as strings such as "1824050.66"; read them with toNumber().
   */
  dataset: Dataset | undefined;
  /** This widget's props: the definition's defaults, then what was saved with --props, --prop or setProps. */
  props: P;
  /** Saves props on the board, merged into the current ones (null removes a key). Every open tab sees the change. */
  setProps(patch: Partial<Record<keyof P, Json | null>>): void;
  /** Category values highlighted on this widget; the inspector, the CLI and the Data tab share them. */
  highlight: ReadonlySet<string>;
  setHighlight(values: string[]): void;
  toggleHighlight(value: string): void;
  /** Renames the widget, as double-clicking the title does. A frameless widget draws its own title and uses these. */
  setTitle(title: string): void;
  /** Sets the description under the title; an empty string removes it. */
  setDescription(description: string): void;
  theme: Theme;
  /** The pixel size of the area the component fills; it changes as the widget is resized. */
  size: { width: number; height: number };
  selected: boolean;
  /** The layout is locked (Q). A widget may still react to clicks. */
  locked: boolean;
}

export interface WidgetDefinition<P extends Props = Props> {
  /** The renderer's name, which must equal the file name without .tsx: widgets/kpi-tiles.tsx is "kpi-tiles". */
  name: string;
  /** One sentence on what the widget shows and what data it expects. nf-canvas renderers prints it. */
  description: string;
  /** Props the widget uses when none are saved. */
  defaults?: P;
  /** The widget itself. It fills the widget's chart area; size says how big that is. */
  component: (props: WidgetProps<P>) => ReactNode;
  /** Optional controls shown in the inspector when the widget is selected. Use setProps to save them. */
  settings?: (props: WidgetProps<P>) => ReactNode;
  /**
   * "card" (the default) draws the widget inside the canvas's card, under its title bar and tabs. "none" gives the
   * widget the whole box: it draws its own card, background, title and edges. The canvas then adds only a small
   * floating bar with a drag grip, a button that opens the data tabs, duplicate and delete. Any element of the
   * widget with the class widget-drag also moves the widget.
   */
  frame?: "card" | "none";
}

/** Declares a custom widget. Default-export the result from widgets/<name>.tsx. */
export function defineWidget<P extends Props = Props>(def: WidgetDefinition<P>): WidgetDefinition<P> {
  return def;
}

export function themeFor(dark: boolean): Theme {
  const ink = dark ? INK.dark : INK.light;
  return { dark, palette: dark ? PALETTE.dark : PALETTE.light, ...ink };
}

/** The pixel size of an element, kept current as it resizes. */
export function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: Math.round(e.contentRect.width), height: Math.round(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/**
 * An ECharts chart that fills its parent and resizes with it. Pass any ECharts option; onEvent receives ECharts
 * events such as click (params.name is the category). Use theme colors for text, grid and series.
 */
export function EChart({ option, onEvent, style }: {
  option: EChartsOption;
  onEvent?: Partial<Record<"click" | "dblclick" | "mouseover" | "mouseout" | "legendselectchanged" | "brushSelected", (params: any) => void>>;
  style?: React.CSSProperties;
}) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const handlers = useRef(onEvent);
  handlers.current = onEvent;
  const optionRef = useRef(option);
  optionRef.current = option;
  useEffect(() => {
    let ro: ResizeObserver | undefined;
    const stop = startChart(el.current!, (c) => {
      chart.current = c;
      c.setOption(optionRef.current, { notMerge: true });
      for (const name of ["click", "dblclick", "mouseover", "mouseout", "legendselectchanged", "brushSelected"] as const) {
        c.on(name, (...args: unknown[]) => { handlers.current?.[name]?.(args[0]); });
      }
      ro = new ResizeObserver(() => c.resize());
      ro.observe(el.current!);
    });
    return () => { ro?.disconnect(); stop(); chart.current = null; };
  }, []);
  useEffect(() => { chart.current?.setOption(option, { notMerge: true }); }, [option]);
  return <div ref={el} style={{ width: "100%", height: "100%", ...style }} />;
}

export { EditableText } from "./components/EditableText";
/** A drop-down menu in the canvas's own style. Use it as you would a <select>: same <option> children, same onChange. */
export { Select } from "./components/Select";

/** A scrollable area. Scrolling inside it scrolls its content instead of panning the canvas. */
export function Scroll({ children, style, className }: { children: ReactNode; style?: React.CSSProperties; className?: string }) {
  return <div className={`nowheel ${className ?? ""}`} style={{ overflow: "auto", height: "100%", ...style }}>{children}</div>;
}

/** Numeric values of a column, with nulls and non-numbers left out. */
export function numbers(rows: Row[], column: string): number[] {
  return rows.map((r) => toNumber(r[column])).filter((v): v is number => v !== null);
}

/** Distinct values of a column as strings, in the order the rows first show them. */
export function distinct(rows: Row[], column: string): string[] {
  const seen = new Set<string>();
  for (const r of rows) seen.add(String(r[column]));
  return [...seen];
}

/** The type for a widget's settings in the shared chart config. Custom widgets rarely need it. */
export type { ChartConfig };
