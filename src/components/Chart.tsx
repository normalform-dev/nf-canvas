import type { ECharts } from "echarts";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { EChartsOption } from "echarts";
import { startChart } from "../lib/echarts";

export interface ChartHandle {
  /** Highlights one category's marks, or clears the highlight when given null. */
  hover(category: string | null): void;
  png(background: string): string | undefined;
}

interface Props {
  option: EChartsOption;
  categories: string[];
  dark: boolean;
  onCategoryClick(category: string): void;
}

// One ECharts instance per widget. It resizes with its box, so resizing a widget redraws the chart to fit.
export const Chart = forwardRef<ChartHandle, Props>(function Chart({ option, categories, dark, onCategoryClick }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const optionRef = useRef(option);
  optionRef.current = option;
  const clickRef = useRef(onCategoryClick);
  clickRef.current = onCategoryClick;
  const catsRef = useRef(categories);
  catsRef.current = categories;

  useEffect(() => {
    let ro: ResizeObserver | undefined;
    const stop = startChart(el.current!, (c) => {
      chart.current = c;
      c.setOption(optionRef.current, { notMerge: true });
      c.on("click", (p: any) => {
        const name = p.componentType === "series" ? (p.seriesType === "scatter" && Array.isArray(p.value) ? catsRef.current[p.dataIndex] : p.name) : undefined;
        if (name !== undefined) clickRef.current(String(name));
      });
      ro = new ResizeObserver(() => c.resize());
      ro.observe(el.current!);
    }, { renderer: "canvas" });
    return () => { ro?.disconnect(); stop(); chart.current = null; };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option, { notMerge: true });
  }, [option, dark]);

  useImperativeHandle(ref, () => ({
    hover(category) {
      const c = chart.current;
      if (!c) return;
      c.dispatchAction({ type: "downplay" });
      c.dispatchAction({ type: "hideTip" });
      if (category === null) return;
      const dataIndex = catsRef.current.indexOf(category);
      if (dataIndex < 0) return;
      c.dispatchAction({ type: "highlight", dataIndex });
      c.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex });
    },
    png(background) {
      return chart.current?.getDataURL({ type: "png", pixelRatio: 2, backgroundColor: background });
    },
  }), []);

  return <div ref={el} className="chart nodrag nopan" />;
});
