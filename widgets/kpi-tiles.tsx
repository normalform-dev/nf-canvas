// An example custom widget: one tile per measure with its latest value, the change from the category before, and a
// sparkline. Clicking a point on a sparkline highlights that category on the widget.
import { defineWidget, compact, distinct, toNumber, type Row } from "nf-canvas/sdk";

type Props = {
  /** The measure columns to show; empty shows every number column. */
  measures: string[];
  /** The category column the sparkline runs along; empty picks the first non-number column. */
  by: string;
  /** "last" shows the latest value, "sum" the total across categories. */
  headline: "last" | "sum";
};

export default defineWidget<Props>({
  name: "kpi-tiles",
  description: "One tile per measure with its latest value (or total), the change from the previous category and a sparkline; works on any table with a category column and number columns.",
  defaults: { measures: [], by: "", headline: "last" },

  component({ dataset, props, theme, highlight, toggleHighlight, size }) {
    if (!dataset) return <p style={{ padding: 12, color: theme.muted }}>This result has no table.</p>;
    const numeric = dataset.columns.filter((c) => c.kind === "number").map((c) => c.name);
    const by = props.by || dataset.columns.find((c) => c.kind !== "number")?.name || "";
    const measures = (props.measures.length ? props.measures : numeric).filter((m) => numeric.includes(m));
    const cats = by ? distinct(dataset.rows, by) : dataset.rows.map((_, i) => String(i + 1));
    const series = (m: string) => cats.map((c) => sumWhere(dataset.rows, by, c, m));
    const columns = Math.max(1, Math.min(measures.length, Math.floor(size.width / 200)));

    return (
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 10, padding: 12, height: "100%", boxSizing: "border-box", overflow: "auto" }} className="nowheel">
        {measures.map((m) => {
          const values = series(m);
          const last = values.at(-1) ?? 0;
          const prev = values.at(-2);
          const headline = props.headline === "sum" ? values.reduce((a, b) => a + b, 0) : last;
          const change = prev ? (last - prev) / Math.abs(prev) : null;
          return (
            <div key={m} style={{ border: `1px solid ${theme.grid}`, borderRadius: 8, padding: "10px 12px", minWidth: 0 }}>
              <div style={{ color: theme.muted, fontSize: 12 }}>{m}{props.headline === "sum" ? " (total)" : ` · ${cats.at(-1) ?? ""}`}</div>
              <div style={{ color: theme.text, fontSize: 26, fontWeight: 600, lineHeight: 1.2 }}>{compact(headline)}</div>
              {change !== null && (
                <div style={{ color: theme.muted, fontSize: 12 }}>
                  {change >= 0 ? "▲" : "▼"} {Math.abs(change * 100).toFixed(1)}% vs {cats.at(-2)}
                </div>
              )}
              <Spark values={values} cats={cats} color={theme.palette[0]} grid={theme.grid} highlight={highlight} onPick={toggleHighlight} />
            </div>
          );
        })}
      </div>
    );
  },

  settings({ dataset, props, setProps }) {
    if (!dataset) return null;
    const numeric = dataset.columns.filter((c) => c.kind === "number").map((c) => c.name);
    const shown = new Set(props.measures.length ? props.measures : numeric);
    return (
      <div className="field">
        <h4>Tiles</h4>
        <div className="checks">
        {numeric.map((m) => (
          <label key={m}>
            <input
              type="checkbox"
              checked={shown.has(m)}
              onChange={() => {
                const next = new Set(shown);
                next.has(m) ? next.delete(m) : next.add(m);
                setProps({ measures: numeric.filter((n) => next.has(n)) });
              }}
            />
            {m}
          </label>
        ))}
        <label>
          <input type="checkbox" checked={props.headline === "sum"} onChange={(e) => setProps({ headline: e.target.checked ? "sum" : "last" })} />
          Show the total instead of the latest value
        </label>
        </div>
      </div>
    );
  },
});

function sumWhere(rows: Row[], by: string, cat: string, m: string) {
  let total = 0;
  for (const r of rows) if (!by || String(r[by]) === cat) total += toNumber(r[m]) ?? 0;
  return total;
}

function Spark({ values, cats, color, grid, highlight, onPick }: {
  values: number[]; cats: string[]; color: string; grid: string; highlight: ReadonlySet<string>; onPick(c: string): void;
}) {
  if (values.length < 2) return null;
  const w = 160, h = 36, pad = 4;
  const min = Math.min(...values), max = Math.max(...values);
  const x = (i: number) => pad + (i * (w - 2 * pad)) / (values.length - 1);
  const y = (v: number) => (max === min ? h / 2 : h - pad - ((v - min) * (h - 2 * pad)) / (max - min));
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: h, marginTop: 6 }} preserveAspectRatio="none">
      <line x1={pad} x2={w - pad} y1={h - pad} y2={h - pad} stroke={grid} />
      <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      {values.map((v, i) => (
        <circle key={cats[i]} cx={x(i)} cy={y(v)} r={highlight.has(cats[i]) ? 4 : 2.5} fill={color} style={{ cursor: "pointer" }} onClick={() => onPick(cats[i])}>
          <title>{`${cats[i]}: ${compact(v)}`}</title>
        </circle>
      ))}
    </svg>
  );
}
