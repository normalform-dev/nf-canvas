import type { ECharts } from "echarts";

// ECharts is most of the app's code, so it loads as its own file, in parallel with the board, and the canvas draws
// before it arrives. Every chart shares the one download.
let library: Promise<typeof import("echarts")> | undefined;
const load = () => (library ??= import("echarts"));
// Start the download at once rather than when the first chart mounts.
void load();

// Charts start one after another, a few per frame, instead of all in one long task, so a board of many widgets stays
// responsive while it loads.
const queue: (() => void)[] = [];
let scheduled = false;
function drain() {
  const start = performance.now();
  while (queue.length && performance.now() - start < 12) queue.shift()!();
  scheduled = queue.length > 0;
  if (scheduled) requestAnimationFrame(drain);
}

/**
 * Creates an ECharts instance in the element when the library and a slot in a frame are ready, then calls ready with
 * it. Returns a function that cancels the start, or disposes the chart once it exists.
 */
export function startChart(el: HTMLElement, ready: (chart: ECharts) => void, opts?: { renderer?: "canvas" | "svg" }): () => void {
  let cancelled = false;
  let chart: ECharts | undefined;
  const job = () => {
    if (cancelled || !el.isConnected) return;
    chart = lib!.init(el, undefined, opts);
    ready(chart);
  };
  let lib: typeof import("echarts") | undefined;
  void load().then((m) => {
    if (cancelled) return;
    lib = m;
    queue.push(job);
    if (!scheduled) { scheduled = true; requestAnimationFrame(drain); }
  });
  return () => {
    cancelled = true;
    const i = queue.indexOf(job);
    if (i >= 0) queue.splice(i, 1);
    chart?.dispose();
  };
}
