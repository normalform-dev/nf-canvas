// Ledger: a frameless, print-styled card for quarterly spend. It draws its own paper card, an editable title, a
// headline figure that counts to whichever quarter you point at, one receipt strip per quarter (net in ink, returns
// hatched on top, so the strip's full height is gross), region chips that re-cut the data, and a receipt footer naming
// the run. It reads the quarterly-spend-trend result: overall[] and byRegion{region: rows[]}, each row with quarter,
// gross, net and returned, and optionally returned_share_pct and net_change_pct.
import { useEffect, useMemo, useRef, useState } from "react";
import { EditableText, Select, compact, defineWidget, full, toNumber, type Row } from "nf-canvas/sdk";
import "./_ledger.css";

type Props = {
  /** "All" or a region name from byRegion. */
  region: string;
};

interface Quarter {
  quarter: string;
  gross: number;
  net: number;
  returned: number;
  returnedShare: number | null;
  netChange: number | null;
}

export default defineWidget<Props>({
  name: "ledger",
  description:
    "A frameless, print-styled card for quarterly spend: headline net, one strip per quarter with net solid and returns hatched (full height is gross), region chips and a receipt footer. Expects the quarterly-spend-trend result (overall[] and byRegion{region: rows[]}, rows with quarter, gross, net, returned).",
  frame: "none",
  defaults: { region: "All" },

  component({ result, widget, props, setProps, highlight, toggleHighlight, theme, size, setTitle, setDescription, selected }) {
    const regions = useMemo(() => regionNames(result), [result]);
    const region = regions.includes(props.region) ? props.region : "All";
    const quarters = useMemo(() => readQuarters(result, region), [result, region]);
    const [hover, setHover] = useState<number | null>(null);

    if (!quarters.length) {
      return (
        <div className={`ledger${theme.dark ? " dark" : ""}`}>
          <div className="ledger-empty">This result has no quarterly rows with gross, net and returned.</div>
        </div>
      );
    }

    // A live update can shorten the list under the pointer, so an index past the end counts as no pointer.
    const pointed = hover !== null && hover < quarters.length;
    const focus = quarters[pointed ? hover : quarters.length - 1];
    const totalNet = quarters.reduce((a, q) => a + q.net, 0);
    const headline = pointed ? focus.net : totalNet;
    const max = Math.max(...quarters.map((q) => q.gross));
    const ticks = niceTicks(max);
    const top = ticks[ticks.length - 1];
    const compactLayout = size.height < 430;
    const showRegions = regions.length > 0 && size.height >= 380;
    const span = `${quarters[0].quarter} – ${quarters[quarters.length - 1].quarter}`;

    return (
      <div className={`ledger${theme.dark ? " dark" : ""}${compactLayout ? " compact" : ""}${highlight.size ? " has-hl" : ""}`}>
        <div className="ledger-mast widget-drag" title="Drag to move">
          <span><b>The Ledger</b> · quarterly spend</span>
          <span>{region === "All" ? "all regions" : region}</span>
        </div>

        <div className="ledger-title">
          <EditableText value={widget.title} label="Title" required onCommit={setTitle} />
          <div className="deck">
            <EditableText
              value={widget.description ?? ""}
              label="Description"
              multiline
              placeholder="Add a deck line"
              showPlaceholder={selected}
              onCommit={setDescription}
            />
          </div>
        </div>

        <div className="ledger-head">
          <div className="ledger-big">
            <span className="label">{pointed ? `Net · ${focus.quarter}` : `Net · ${span}`}</span>
            <CountUp value={headline} />
          </div>
          <div className="ledger-stats">
            <div>
              {pointed ? "gross" : "gross, all quarters"}
              <strong>{compact(pointed ? focus.gross : quarters.reduce((a, q) => a + q.gross, 0))}</strong>
            </div>
            <div>
              returned
              <strong>{fmtPct(pointed ? share(focus) : shareOf(quarters))}</strong>
            </div>
            {pointed && focus.netChange !== null && (
              <div>
                net vs prior
                <strong className={focus.netChange >= 0 ? "up" : "down"}>
                  {focus.netChange >= 0 ? "▲" : "▼"} {Math.abs(focus.netChange).toFixed(1)}%
                </strong>
              </div>
            )}
          </div>
        </div>

        <div className="ledger-chart">
          <div className="ledger-bars" onMouseLeave={() => setHover(null)}>
            {ticks.slice(1).map((t) => (
              <div key={t} className="ledger-gridline" style={{ bottom: `${(t / top) * 100}%` }}>
                <span>{compact(t)}</span>
              </div>
            ))}
            {quarters.map((q, i) => {
              const newYear = i > 0 && year(q.quarter) !== year(quarters[i - 1].quarter);
              return (
                <div
                  key={q.quarter}
                  className={`ledger-col${newYear ? " gap" : ""}${hover === i ? " focus" : ""}${highlight.has(q.quarter) ? " hl" : ""}`}
                  style={{ ["--i" as string]: i }}
                  tabIndex={0}
                  role="button"
                  aria-label={`${q.quarter}: net ${full(q.net)}, returned ${full(q.returned)}, gross ${full(q.gross)}`}
                  title={`${q.quarter}\nnet ${full(round(q.net))}\nreturned ${full(round(q.returned))}\ngross ${full(round(q.gross))}\nClick to highlight`}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  onClick={() => toggleHighlight(q.quarter)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); toggleHighlight(q.quarter); } }}
                >
                  <div className="stack" style={{ height: `${(q.gross / top) * 100}%` }}>
                    {q.returned > 0 && <div className="ret" style={{ height: `${(q.returned / q.gross) * 100}%` }} />}
                    <div className="net" style={{ flex: 1 }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="ledger-axis">
            {quarters.map((q, i) => {
              const newYear = i === 0 || year(q.quarter) !== year(quarters[i - 1].quarter);
              return (
                <span key={q.quarter} className={`${i > 0 && newYear ? "gap" : ""}${newYear ? " year" : ""}`}>
                  {newYear ? q.quarter : q.quarter.replace(/^\d{4}-/, "")}
                </span>
              );
            })}
          </div>
          <div className="ledger-legend">
            <span><i className="k-net" />net</span>
            <span><i className="k-ret" />returned</span>
            <span>strip height = gross</span>
          </div>
        </div>

        {showRegions ? (
          <div className="ledger-regions">
            {["All", ...regions].map((r) => (
              <button key={r} className={r === region ? "on" : ""} aria-pressed={r === region} onClick={() => setProps({ region: r })}>{r}</button>
            ))}
          </div>
        ) : <div />}

        <div className="ledger-foot">
          <span>{widget.runId ?? "no run"}{widget.script ? ` · ${widget.script}` : ""}</span>
          <span>{quarters.length} quarters · nf evidence on the Source tab</span>
        </div>
      </div>
    );
  },

  settings({ result, props, setProps }) {
    const regions = regionNames(result);
    if (!regions.length) return null;
    return (
      <div className="field">
        <h4>Region</h4>
        <Select aria-label="Region" value={regions.includes(props.region) ? props.region : "All"} onChange={(e) => setProps({ region: e.target.value })}>
          {["All", ...regions].map((r) => <option key={r}>{r}</option>)}
        </Select>
      </div>
    );
  },
});

/** The headline number, counting from its last value to the new one. */
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 420);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * eased;
      setShown(v);
      from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  const [num, unit] = splitCompact(shown);
  return <span className="num">{num}<small>{unit}</small></span>;
}

function readQuarters(result: unknown, region: string): Quarter[] {
  const r = result as { overall?: Row[]; byRegion?: Record<string, Row[]> } | null;
  const rows = region === "All" ? r?.overall : r?.byRegion?.[region];
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => ({
      quarter: String(row.quarter ?? ""),
      gross: toNumber(row.gross) ?? NaN,
      net: toNumber(row.net) ?? NaN,
      returned: toNumber(row.returned) ?? NaN,
      returnedShare: toNumber(row.returned_share_pct),
      netChange: toNumber(row.net_change_pct),
    }))
    .filter((q) => q.quarter && [q.gross, q.net, q.returned].every(Number.isFinite) && q.gross > 0)
    .sort((a, b) => a.quarter.localeCompare(b.quarter));
}

function regionNames(result: unknown): string[] {
  const by = (result as { byRegion?: unknown } | null)?.byRegion;
  return by && typeof by === "object" && !Array.isArray(by) ? Object.keys(by).sort() : [];
}

const year = (q: string) => q.slice(0, 4);
const round = (v: number) => Math.round(v * 100) / 100;
const share = (q: Quarter) => q.returnedShare ?? (q.returned / q.gross) * 100;
const shareOf = (qs: Quarter[]) => (qs.reduce((a, q) => a + q.returned, 0) / qs.reduce((a, q) => a + q.gross, 0)) * 100;
const fmtPct = (v: number) => `${v.toFixed(1)}%`;

function splitCompact(v: number): [string, string] {
  const s = compact(v);
  const m = /^([\d.,-]+)\s*(\D*)$/.exec(s);
  return m ? [m[1], m[2]] : [s, ""];
}

/** Round gridlines: 0 up to a step of 1, 2 or 5 times a power of ten that covers max. */
function niceTicks(max: number): number[] {
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let t = 0; t < max + step * 0.999; t += step) out.push(t);
  return out;
}
