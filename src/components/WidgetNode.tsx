import { type Node, type NodeProps, NodeResizer } from "@xyflow/react";
import { memo, useRef, useState } from "react";
import { INK } from "../lib/chart";
import { useActions, useWidgetModel } from "../lib/model";
import type { Widget } from "../types";
import { Chart, type ChartHandle } from "./Chart";
import { DataTable } from "./DataTable";
import { EditableText } from "./EditableText";
import { CustomWidget, useRenderer } from "./CustomWidget";

export type WidgetNodeType = Node<{ widget: Widget }, "widget">;

type Tab = "chart" | "split" | "data" | "json" | "source";

export const WidgetNode = memo(function WidgetNode({ data, selected }: NodeProps<WidgetNodeType>) {
  const { widget } = data;
  const actions = useActions();
  const { datasets, ds, model } = useWidgetModel(widget, actions.dark);
  const renderer = widget.config.renderer;
  const [tab, setTab] = useState<Tab>(!renderer && model?.config.chart === "table" ? "data" : "chart");
  const loaded = useRenderer(renderer);
  const frameless = !!renderer && loaded.state === "ready" && loaded.def.frame === "none";
  // A frameless widget can open the canvas's card for a moment, to read its data or source.
  const [cardOpen, setCardOpen] = useState(false);
  const chartRef = useRef<ChartHandle>(null);
  const highlight = new Set(widget.config.highlight ?? []);
  const warnings = widget.provenance.warnings ?? [];
  const drawable = !!model && model.config.chart !== "table" && model.series.length > 0;

  const toggleHighlight = (cat: string) => {
    const next = new Set(highlight);
    next.has(cat) ? next.delete(cat) : next.add(cat);
    actions.setConfig(widget.id, { ...widget.config, highlight: [...next] });
  };

  const exportPng = () => {
    const url = chartRef.current?.png(actions.dark ? INK.dark.surface : INK.light.surface);
    if (url) download(url, `${slug(widget.title)}.png`);
  };
  const exportCsv = () => {
    if (!ds) return;
    const cols = ds.columns.map((c) => c.name);
    const esc = (v: unknown) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const csv = [cols.join(","), ...ds.rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
    download(URL.createObjectURL(new Blob([csv], { type: "text/csv" })), `${slug(widget.title)}.csv`);
  };

  // Until its renderer loads, a custom widget does not know whether it draws its own card, so it draws neither.
  if (renderer && loaded.state === "loading") {
    return (
      <div className="widget-frameless widget-loading">
        <span className="widget-drag grip-fill" />
      </div>
    );
  }

  if (frameless && !cardOpen) {
    return (
      <div className={`widget-frameless${selected ? " selected" : ""}`}>
        <NodeResizer isVisible={selected && !actions.locked} minWidth={320} minHeight={240} lineClassName="resize-line" handleClassName="resize-handle" />
        <div className="float-bar">
          <span className="widget-drag grip" title="Drag to move" aria-hidden="true">⠿</span>
          <button title="Show the data, raw JSON and source" onClick={() => { setCardOpen(true); setTab("data"); }}>Data</button>
          <button title="Duplicate" aria-label="Duplicate widget" onClick={() => actions.duplicate(widget.id)}>⧉</button>
          <button title={actions.locked ? "Unlock the layout (Q) to delete" : "Delete"} aria-label="Delete widget" disabled={actions.locked} onClick={() => actions.remove(widget.id)}>✕</button>
        </div>
        <CustomWidget renderer={renderer!} widget={widget} datasets={datasets} dataset={ds} selected={!!selected} />
      </div>
    );
  }

  return (
    <div className={`widget${selected ? " selected" : ""}`}>
      <NodeResizer isVisible={selected && !actions.locked} minWidth={320} minHeight={240} lineClassName="resize-line" handleClassName="resize-handle" />
      <div className="widget-head widget-drag">
        <div className="title-block">
          <EditableText
            className="title"
            label="Title"
            value={widget.title}
            required
            onCommit={(t) => actions.setTitle(widget.id, t)}
          />
          <EditableText
            className="question"
            label="Description"
            value={widget.question ?? ""}
            multiline
            placeholder="Add a description"
            showPlaceholder={selected}
            onCommit={(q) => actions.setDescription(widget.id, q)}
          />
        </div>
        <div className="widget-actions nodrag">
          {frameless && <button title="Back to the widget's own card" onClick={() => { setCardOpen(false); setTab("chart"); }}>◱ Card</button>}
          <button title={renderer ? "PNG export covers built-in charts only" : "Download the chart as PNG"} onClick={exportPng} disabled={!!renderer || !drawable || (tab !== "chart" && tab !== "split")}>PNG</button>
          <button title="Download the rows as CSV" onClick={exportCsv} disabled={!ds}>CSV</button>
          <button title="Duplicate" aria-label="Duplicate widget" onClick={() => actions.duplicate(widget.id)}>⧉</button>
          <button title={actions.locked ? "Unlock the layout (Q) to delete" : "Delete"} aria-label="Delete widget" disabled={actions.locked} onClick={() => actions.remove(widget.id)}>✕</button>
        </div>
      </div>

      <div className="tabs nodrag" role="group" aria-label="View">
        {(["chart", "split", "data", "json", "source"] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? "on" : ""} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {TAB_LABEL[t]}{t === "data" && ds ? ` · ${ds.rows.length}` : ""}
          </button>
        ))}
        {warnings.length > 0 && <span className="warn-pill" title={warnings.join("\n")}>⚠ {warnings.length} warning{warnings.length > 1 ? "s" : ""}</span>}
        {highlight.size > 0 && (
          <button className="clear-hl" onClick={() => actions.setConfig(widget.id, { ...widget.config, highlight: [] })}>
            Clear highlight ({highlight.size})
          </button>
        )}
      </div>

      <div className="widget-body">
        {(tab === "chart" || tab === "split") && renderer && (
          <div className={tab === "split" ? "split" : "custom-host"}>
            <CustomWidget renderer={renderer} widget={widget} datasets={datasets} dataset={ds} selected={!!selected} />
            {tab === "split" && ds && <DataTable ds={ds} xColumn={model?.config.x} highlight={highlight} onHoverCategory={() => {}} />}
          </div>
        )}
        {tab === "chart" && !renderer &&
          (drawable ? (
            <Chart ref={chartRef} option={model!.option} categories={model!.categories} dark={actions.dark} onCategoryClick={toggleHighlight} />
          ) : (
            <div className="empty-chart">
              {ds && ds.rows.length === 0
                ? "This result has no rows, so there is nothing to draw."
                : model?.config.chart === "table" ? "This widget is set to show a table." : "Nothing to draw: pick a category and a numeric measure in the inspector."}
              {ds && ds.rows.length > 0 && <DataTable ds={ds} xColumn={model?.config.x} highlight={highlight} onHoverCategory={() => {}} />}
            </div>
          ))}
        {tab === "split" && !renderer && ds && (
          <div className="split">
            {drawable && <Chart ref={chartRef} option={model!.option} categories={model!.categories} dark={actions.dark} onCategoryClick={toggleHighlight} />}
            <DataTable ds={ds} xColumn={model?.config.x} highlight={highlight} onHoverCategory={(c) => chartRef.current?.hover(c)} />
          </div>
        )}
        {tab === "data" && ds && (
          <DataTable ds={ds} xColumn={model?.config.x} highlight={highlight} onHoverCategory={() => {}} />
        )}
        {tab === "json" && <pre className="json nodrag nopan nowheel" tabIndex={0} aria-label="Raw JSON result">{JSON.stringify(widget.result, null, 2)}</pre>}
        {tab === "source" && <Source widget={widget} />}
      </div>
    </div>
  );
});

const TAB_LABEL: Record<Tab, string> = { chart: "Chart", split: "Chart + data", data: "Data", json: "Raw JSON", source: "Source" };

function Source({ widget }: { widget: Widget }) {
  const p = widget.provenance;
  return (
    <div className="source nodrag nopan nowheel">
      {widget.question && <p><b>Question</b> {widget.question}</p>}
      {p.runId ? (
        <>
          <p><b>Run</b> <code>{p.runId}</code> {p.script && <>· script <code>{p.script}</code></>}</p>
          <p className="muted">Read the whole envelope with <code>nf runs show {p.runId}</code></p>
        </>
      ) : (
        <p className="muted">Pushed as a bare result, with no nf envelope.</p>
      )}
      {p.sources?.length ? <p><b>Sources</b> {p.sources.join(", ")}</p> : null}
      {(p.warnings ?? []).length > 0 && (
        <div className="warnings">
          <b>Warnings</b>
          <ul>{p.warnings!.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </div>
      )}
      {(p.statements ?? []).length > 0 && (
        <>
          <b>Evidence · {p.statements!.length} statements</b>
          {p.statements!.map((s) => (
            <details key={s.ref}>
              <summary><code>{s.ref}</code> {s.source} · {s.rows ?? "?"} rows</summary>
              <pre>{s.statement}</pre>
            </details>
          ))}
        </>
      )}
      <p className="muted">Pushed {new Date(widget.createdAt).toLocaleString()}</p>
    </div>
  );
}

function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "widget";
