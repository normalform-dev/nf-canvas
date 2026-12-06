import { useMemo, useState } from "react";
import type { Dataset } from "../lib/datasets";

const PAGE = 100;

interface Props {
  ds: Dataset;
  xColumn?: string;
  highlight: Set<string>;
  onHoverCategory(category: string | null): void;
}

// The rows exactly as the script returned them: decimals stay strings, nothing is rounded. Sorting is only a view.
export function DataTable({ ds, xColumn, highlight, onHoverCategory }: Props) {
  const [sort, setSort] = useState<{ col: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);

  const rows = useMemo(() => {
    if (!sort) return ds.rows;
    const num = ds.columns.find((c) => c.name === sort.col)?.kind === "number";
    return [...ds.rows].sort((a, b) => {
      const va = a[sort.col], vb = b[sort.col];
      if (va == null) return 1;
      if (vb == null) return -1;
      const d = num ? Number(va) - Number(vb) : String(va).localeCompare(String(vb), undefined, { numeric: true });
      return d * sort.dir;
    });
  }, [ds, sort]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE);
  const toggle = (col: string) =>
    setSort((s) => (s?.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null));

  if (ds.rows.length === 0) return <div className="table-wrap empty-rows">This result has no rows.</div>;

  return (
    <div className="table-wrap nodrag nopan nowheel">
      <table>
        <thead>
          <tr>
            {ds.columns.map((c) => (
              <th
                key={c.name}
                className={c.kind === "number" ? "num" : ""}
                aria-sort={sort?.col === c.name ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
              >
                <button type="button" onClick={() => toggle(c.name)} title={`${c.kind} · ${c.distinct} distinct. Click to sort`}>
                  {c.name}
                  <span className="sort" aria-hidden="true">{sort?.col === c.name ? (sort.dir === 1 ? " ▲" : " ▼") : ""}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody onMouseLeave={() => onHoverCategory(null)}>
          {shown.map((r, i) => {
            const cat = xColumn ? String(r[xColumn]) : "";
            return (
              <tr key={i} className={highlight.has(cat) ? "hl" : ""} onMouseEnter={() => xColumn && onHoverCategory(cat)}>
                {ds.columns.map((c) => (
                  <td key={c.name} className={c.kind === "number" ? "num" : ""}>
                    {r[c.name] === null || r[c.name] === undefined ? <span className="null">null</span> : String(r[c.name])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="table-foot">
        <span>{plural(ds.rows.length, "row")} · {plural(ds.columns.length, "column")}</span>
        {pages > 1 && (
          <span className="pager">
            <button disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">‹</button>
            {page + 1} / {pages}
            <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page">›</button>
          </span>
        )}
      </div>
    </div>
  );
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
