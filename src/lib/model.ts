import { createContext, useContext, useMemo } from "react";
import type { ChartConfig, Widget } from "../types";
import { buildChart } from "./chart";
import { defaultDataset, findDatasets } from "./datasets";

/** The datasets in a widget's result, the one it draws, and the chart built from it. */
export function useWidgetModel(widget: Widget, dark: boolean) {
  const datasets = useMemo(() => findDatasets(widget.result), [widget.result]);
  const ds = datasets.find((d) => d.path === widget.config.path) ?? defaultDataset(datasets);
  const model = useMemo(() => (ds ? buildChart(ds, widget.config, dark) : undefined), [ds, widget.config, dark]);
  return { datasets, ds, model };
}

export interface BoardActions {
  dark: boolean;
  /** The layout is locked: widgets cannot be moved, resized or deleted. */
  locked: boolean;
  setConfig(id: string, config: ChartConfig): void;
  setTitle(id: string, title: string): void;
  /** Sets the description, which the board stores as the widget's question; an empty string removes it. */
  setDescription(id: string, description: string): void;
  remove(id: string): void;
  duplicate(id: string): void;
}

export const ActionsContext = createContext<BoardActions | null>(null);
export const useActions = () => useContext(ActionsContext)!;
