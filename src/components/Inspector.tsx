import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { PALETTE } from "../lib/chart";
import { useRendererNames } from "../lib/renderers";
import { CustomSettings } from "./CustomWidget";
import { useActions, useWidgetModel } from "../lib/model";
import type { Aggregate, ChartConfig, ChartType, Widget } from "../types";

const CHARTS: { id: ChartType; label: string; name?: string }[] = [
  { id: "bar", label: "Bar" },
  { id: "bar-horizontal", label: "Bar →", name: "Horizontal bar" },
  { id: "bar-stacked", label: "Stacked" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
  { id: "area-stacked", label: "Stacked area" },
  { id: "scatter", label: "Scatter" },
  { id: "pie", label: "Donut" },
  { id: "table", label: "Table" },
];

// The settings of the selected widget. Every change saves to the board at once, so another tab sees it too.
export function Inspector({ widget, onClose }: { widget: Widget; onClose(): void }) {
  const actions = useActions();
  const { datasets, ds, model } = useWidgetModel(widget, actions.dark);
  const [filter, setFilter] = useState("");
  const texts = (
    <>
      <div className="inspector-head">
        <h2>Widget settings</h2>
        <button type="button" onClick={onClose} aria-label="Close widget settings" title="Close (Esc)">✕</button>
      </div>
      <Field label="Title">
        <TextField value={widget.title} required onCommit={(t) => actions.setTitle(widget.id, t)} label="Title" />
      </Field>
      <Field label="Description">
        <TextField value={widget.question ?? ""} multiline placeholder="What this widget answers" onCommit={(q) => actions.setDescription(widget.id, q)} label="Description" />
      </Field>
      <Field label="Widget ID">
        <CopyField value={widget.id} />
      </Field>
    </>
  );
  const renderer = widget.config.renderer;
  const rendererNames = useRendererNames();
  const rendererField = (
    <Field label="Drawn by">
      <Select
        value={renderer ?? ""}
        onChange={(e) => actions.setConfig(widget.id, { ...widget.config, renderer: e.target.value || undefined })}
      >
        <option value="">Built-in chart</option>
        {rendererNames.map((n) => <option key={n} value={n}>Custom: {n}</option>)}
        {renderer && !rendererNames.includes(renderer) && <option value={renderer}>Custom: {renderer} (missing)</option>}
      </Select>
    </Field>
  );
  if (renderer) {
    return (
      <aside className="inspector" aria-label="Widget settings">
        {texts}
        {rendererField}
        {datasets.length > 1 && (
          <Field label="Table in the result">
            <Select value={ds?.path ?? ""} onChange={(e) => actions.setConfig(widget.id, { ...widget.config, path: e.target.value })}>
              {datasets.map((d) => <option key={d.path} value={d.path}>{d.label} · {d.rows.length} rows</option>)}
            </Select>
          </Field>
        )}
        <CustomSettings renderer={renderer} widget={widget} datasets={datasets} dataset={ds} selected />
        <Field label="Props (JSON)">
          <JsonField value={widget.config.props ?? {}} onCommit={(props) => actions.setConfig(widget.id, { ...widget.config, props })} />
        </Field>
      </aside>
    );
  }
  if (!ds || !model) return <aside className="inspector" aria-label="Widget settings">{texts}{rendererField}<p className="muted">This widget's result has no table to draw.</p></aside>;

  const cfg = model.config;
  const set = (patch: Partial<ChartConfig>) => actions.setConfig(widget.id, { ...widget.config, ...patch });
  const numeric = ds.columns.filter((c) => c.kind === "number");
  const palette = actions.dark ? PALETTE.dark : PALETTE.light;
  const highlight = new Set(cfg.highlight ?? []);
  const cats = model.categories.filter((c) => c.toLowerCase().includes(filter.toLowerCase()));

  return (
    <aside className="inspector" aria-label="Widget settings">
      {texts}
      {rendererField}

      {datasets.length > 1 && (
        <Field label="Table in the result">
          <Select value={ds.path} onChange={(e) => set({ path: e.target.value, x: undefined, y: undefined, series: undefined, highlight: [], colors: {} })}>
            {datasets.map((d) => <option key={d.path} value={d.path}>{d.label} · {d.rows.length} rows</option>)}
          </Select>
        </Field>
      )}

      <Field label="Chart type">
        <div className="chips">
          {CHARTS.map((c) => (
            <button key={c.id} className={cfg.chart === c.id ? "on" : ""} aria-pressed={cfg.chart === c.id} aria-label={c.name} onClick={() => set({ chart: c.id })}>{c.label}</button>
          ))}
        </div>
      </Field>

      <Field label={cfg.chart === "pie" ? "Slices" : "Category axis (x)"}>
        <Select value={cfg.x ?? ""} onChange={(e) => set({ x: e.target.value, highlight: [] })}>
          {ds.columns.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.kind})</option>)}
        </Select>
      </Field>

      <Field label={cfg.series ? "Measure" : "Measures (one value axis)"}>
        <div className="checks">
          {numeric.map((c) => (
            <label key={c.name}>
              <input
                type={cfg.series || cfg.chart === "pie" ? "radio" : "checkbox"}
                name={`y-${widget.id}`}
                checked={cfg.y.includes(c.name)}
                onChange={(e) => {
                  if (cfg.series || cfg.chart === "pie") return set({ y: [c.name] });
                  const y = e.target.checked ? [...cfg.y, c.name] : cfg.y.filter((n) => n !== c.name);
                  set({ y: y.length ? y : cfg.y });
                }}
              />
              {c.name}
            </label>
          ))}
        </div>
        {!cfg.series && cfg.y.length > 1 && <p className="hint">Several measures share one axis, so keep them on the same scale.</p>}
      </Field>

      {cfg.chart !== "pie" && (
        <Field label="Split into series by">
          <Select value={cfg.series ?? ""} onChange={(e) => set({ series: e.target.value, colors: {} })}>
            <option value="">None</option>
            {ds.columns.filter((c) => c.kind !== "number" && c.name !== cfg.x).map((c) => (
              <option key={c.name} value={c.name}>{c.name} ({c.distinct})</option>
            ))}
          </Select>
        </Field>
      )}

      <div className="row2">
        <Field label="Combine rows by">
          <Select value={cfg.aggregate} onChange={(e) => set({ aggregate: e.target.value as Aggregate })}>
            {["sum", "avg", "min", "max", "count", "first"].map((a) => <option key={a}>{a}</option>)}
          </Select>
        </Field>
        <Field label="Order">
          <Select value={cfg.sort} onChange={(e) => set({ sort: e.target.value as ChartConfig["sort"] })}>
            <option value="none">As returned</option>
            <option value="x-asc">Category A→Z</option>
            <option value="x-desc">Category Z→A</option>
            <option value="value-desc">Largest first</option>
            <option value="value-asc">Smallest first</option>
          </Select>
        </Field>
      </div>

      <Field label="Display">
        <div className="checks">
          <label><input type="checkbox" checked={cfg.legend !== false} onChange={(e) => set({ legend: e.target.checked })} />Legend</label>
          <label><input type="checkbox" checked={!!cfg.labels} onChange={(e) => set({ labels: e.target.checked })} />Value labels</label>
          {(cfg.chart === "line" || cfg.chart.startsWith("area")) && (
            <>
              <label><input type="checkbox" checked={!!cfg.smooth} onChange={(e) => set({ smooth: e.target.checked })} />Smooth lines</label>
              <label><input type="checkbox" checked={cfg.zeroBased !== false} onChange={(e) => set({ zeroBased: e.target.checked })} />Start axis at zero</label>
            </>
          )}
        </div>
      </Field>

      {cfg.chart !== "table" && model.series.length > 0 && cfg.chart !== "pie" && (
        <Field label="Colors">
          <div className="colors">
            {model.series.map((s) => (
              <label key={s.key} className="color-row">
                <input type="color" value={s.color} onChange={(e) => set({ colors: { ...cfg.colors, [s.key]: e.target.value } })} />
                <span>{s.key}</span>
                {cfg.colors?.[s.key] && <button className="link" onClick={() => { const c = { ...cfg.colors }; delete c[s.key]; set({ colors: c }); }}>reset</button>}
              </label>
            ))}
          </div>
          <div className="swatches">
            {palette.map((hex) => <span key={hex} style={{ background: hex }} title={hex} />)}
          </div>
          {cfg.colors && Object.keys(cfg.colors).length > 0 && <button className="link" onClick={() => set({ colors: {} })}>Reset all to the palette</button>}
        </Field>
      )}

      {cfg.chart !== "table" && (
        <Field label={`Highlight (${highlight.size} of ${model.categories.length}) — or click a mark`}>
          {model.categories.length > 12 && <input className="filter" placeholder="Filter categories…" aria-label="Filter categories" autoComplete="off" value={filter} onChange={(e) => setFilter(e.target.value)} />}
          <div className="hl-list">
            {cats.map((c) => (
              <label key={c}>
                <input
                  type="checkbox"
                  checked={highlight.has(c)}
                  onChange={() => {
                    const next = new Set(highlight);
                    next.has(c) ? next.delete(c) : next.add(c);
                    set({ highlight: [...next] });
                  }}
                />
                {c}
              </label>
            ))}
          </div>
          {highlight.size > 0 && <button className="link" onClick={() => set({ highlight: [] })}>Clear highlight</button>}
        </Field>
      )}
    </aside>
  );
}

// The widget's id, read-only, with a button that copies it for the command line (nf-canvas show <id>).
function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { setCopied(false); }, [value]);
  const copy = () => navigator.clipboard.writeText(value).then(() => {
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  });
  return (
    <div className="copy-field">
      <input className="text-field" readOnly value={value} aria-label="Widget ID" onFocus={(e) => e.currentTarget.select()} />
      <button type="button" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

// A field that saves when it loses focus or on Enter (Shift+Enter adds a line in the description). It follows a change
// that arrives from elsewhere, such as the command line, unless you are typing in it.
function TextField({ value, onCommit, required, multiline, placeholder, label }: {
  value: string; onCommit(v: string): void; required?: boolean; multiline?: boolean; placeholder?: string; label: string;
}) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setDraft(value); }, [value]);
  const commit = () => {
    const next = draft.trim();
    if ((required && !next) || next === value) { setDraft(value); return; }
    onCommit(next);
  };
  const props = {
    className: "text-field",
    value: draft,
    placeholder,
    "aria-label": label,
    onFocus: () => { focused.current = true; },
    onBlur: () => { focused.current = false; commit(); },
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      e.stopPropagation();
      if (e.key === "Escape") { setDraft(value); focused.current = false; (e.target as HTMLElement).blur(); }
      else if (e.key === "Enter" && !(multiline && e.shiftKey)) { e.preventDefault(); (e.target as HTMLElement).blur(); }
    },
  };
  return multiline ? <textarea rows={3} {...props} /> : <input {...props} />;
}

// The custom widget's props as JSON. It saves on blur when the text is a JSON object, and follows changes made
// elsewhere, such as by the widget itself or the command line, unless you are typing in it.
function JsonField({ value, onCommit }: { value: Record<string, unknown>; onCommit(v: Record<string, unknown>): void }) {
  const text = JSON.stringify(value, null, 2);
  const [draft, setDraft] = useState(text);
  const [bad, setBad] = useState<string | null>(null);
  const focused = useRef(false);
  const errorId = useId();
  useEffect(() => { if (!focused.current) { setDraft(text); setBad(null); } }, [text]);
  return (
    <>
      <textarea
        className={`json-field${bad ? " bad" : ""}`}
        value={draft}
        spellCheck={false}
        aria-label="Props as JSON"
        aria-invalid={!!bad}
        aria-describedby={bad ? errorId : undefined}
        onFocus={() => { focused.current = true; }}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        onBlur={() => {
          focused.current = false;
          try {
            const parsed = JSON.parse(draft || "{}");
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Props must be a JSON object");
            setBad(null);
            if (JSON.stringify(parsed) !== JSON.stringify(value)) onCommit(parsed);
          } catch (err) {
            setBad(err instanceof Error ? err.message : String(err));
          }
        }}
      />
      {bad && (
        <p className="field-error" id={errorId} role="alert">
          Nothing was saved. Props must be a JSON object, with names and text in double quotes, such as{" "}
          <code>{'{"region": "West"}'}</code>. The parser said: {bad.replace(/\.$/, "")}.
        </p>
      )}
    </>
  );
}

// The id of the heading of the field a control sits in, so a select can name itself by that heading.
const FieldLabel = createContext<string | undefined>(undefined);

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section className="field">
      <h3 id={id}>{label}</h3>
      <FieldLabel.Provider value={id}>{children}</FieldLabel.Provider>
    </section>
  );
}

// A select named by its field's heading, so a screen reader says "Category axis (x)" and not just "popup button".
function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select aria-labelledby={useContext(FieldLabel)} {...props} />;
}
