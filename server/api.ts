// The board API, mounted into Vite's dev and preview servers. The server owns the board: it keeps every widget in
// data/board.json, so a push that arrives while no browser tab is open is kept, and it streams each change to open
// tabs over server-sent events.
//
//   GET    /api/board          the whole board
//   GET    /api/widgets        a summary of every widget, without results
//   GET    /api/widgets/:id    one widget's settings, its effective chart, and the tables and columns it can draw
//   POST   /api/widgets        create a widget from a push payload (see PushPayload) or a duplicate
//   PATCH  /api/widgets/:id    change a widget's title, question (its description), layout or chart config;
//                              configPatch merges into the config,
//                              and a null value in it removes that setting
//   DELETE /api/widgets/:id    remove a widget
//   GET    /api/events         server-sent events: created, updated, deleted
//   GET    /api/renderers      the custom widgets in widgets/*.tsx, each with its description, defaults and any error
//                              loading it (the dev server loads each file to check it; preview lists names only)
//
// :id is a widget id, a unique prefix of one, or "last" for the widget created most recently.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { isRunnableDevEnvironment, type Plugin, type ViteDevServer } from "vite";
import { buildChart } from "../src/lib/chart";
import { defaultDataset, findDatasets } from "../src/lib/datasets";
import type { Aggregate, Board, ChartConfig, ChartType, PushPayload, Widget } from "../src/types";

const MAX_BODY = 20 * 1024 * 1024;
const DEFAULT_SIZE = { width: 640, height: 440 };
const GAP = 40;

export function boardApi(file: string, widgetDirs: string[]): Plugin {
  rendererDirs = widgetDirs;
  const store = new BoardStore(file);
  let dev: ViteDevServer | undefined;
  const clients = new Set<ServerResponse>();

  const broadcast = (event: string, payload: unknown, origin?: string) => {
    const msg = `event: ${event}\ndata: ${JSON.stringify({ origin, payload })}\n\n`;
    for (const res of clients) res.write(msg);
  };

  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/")) return next();
    const origin = req.headers["x-canvas-client"] as string | undefined;
    try {
      if (url.pathname === "/api/events" && req.method === "GET") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
        res.write(": connected\n\n");
        clients.add(res);
        const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
        req.on("close", () => { clearInterval(ping); clients.delete(res); });
        return;
      }
      if (url.pathname === "/api/board" && req.method === "GET") return json(res, 200, store.board);
      if (url.pathname === "/api/widgets" && req.method === "GET") return json(res, 200, store.board.widgets.map(summary));
      if (url.pathname === "/api/renderers" && req.method === "GET") return json(res, 200, await listRenderers(dev));

      if (url.pathname === "/api/widgets" && req.method === "POST") {
        const body = await readJson(req);
        let widget: Widget;
        if (body.duplicateOf) widget = store.duplicate(String(body.duplicateOf));
        else {
          // Chart options sent with a push are checked like any other change, so a bad column refuses the push.
          const input = toWidgetInput(body as PushPayload);
          validateConfig(input as Widget, input.config);
          widget = store.create(input);
        }
        broadcast("created", widget, origin);
        return json(res, 201, { ok: true, id: widget.id, title: widget.title });
      }
      const r = url.pathname.match(/^\/api\/widgets\/([\w-]+)\/result$/);
      if (r && req.method === "PUT") {
        const { widget, dropped } = store.replaceResult(r[1], await readJson(req));
        broadcast("updated", widget, origin);
        return json(res, 200, { ok: true, widget: detail(widget), droppedHighlight: dropped });
      }
      const m = url.pathname.match(/^\/api\/widgets\/([\w-]+)$/);
      if (m && req.method === "GET") return json(res, 200, detail(store.get(m[1])));
      if (m && req.method === "PATCH") {
        const widget = store.update(m[1], await readJson(req));
        broadcast("updated", widget, origin);
        return json(res, 200, { ok: true, widget: detail(widget) });
      }
      if (m && req.method === "DELETE") {
        const removed = store.remove(m[1]);
        broadcast("deleted", { id: removed.id }, origin);
        return json(res, 200, { ok: true, id: removed.id, title: removed.title });
      }
      return json(res, 404, { ok: false, error: `No route for ${req.method} ${url.pathname}` });
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      return json(res, status, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  };

  return {
    name: "nf-canvas-board-api",
    configureServer(server) {
      dev = server;
      // Vite watches only the app folder by itself; watching your widget folder brings new and edited widgets live.
      for (const dir of rendererDirs) server.watcher.add(dir);
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) { server.middlewares.use(handler); },
  };
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// Turns a push payload into the parts of a widget. A payload carries either the whole nf envelope, from which the
// result and its provenance are taken, or a bare result.
function toWidgetInput(p: PushPayload): Omit<Widget, "id" | "position" | "size" | "createdAt"> {
  if (!p || typeof p !== "object") throw new HttpError(400, "The body must be a JSON object");
  let result: unknown = p.result;
  let provenance: Widget["provenance"] = {};
  if (p.envelope) {
    const env = p.envelope as Record<string, any>;
    if (env.ok !== true) {
      const code = env.error?.code ?? "unknown";
      throw new HttpError(422, `The envelope is from a run that failed (${code}), so it has no result to chart`);
    }
    result = env.result;
    provenance = {
      runId: env.run?.id,
      script: env.script?.name,
      warnings: Array.isArray(env.warnings) ? env.warnings.map(String) : [],
      statements: Array.isArray(env.evidence)
        ? env.evidence.map((e: any) => ({ ref: e.ref, source: e.source, statement: e.statement ?? e.portable, rows: e.rows }))
        : [],
      sources: Array.isArray(env.sources) ? env.sources.map((s: any) => `${s.name ?? s.source ?? ""} ${s.engine ?? ""}`.trim()) : [],
    };
  }
  if (result === undefined) throw new HttpError(400, "The payload needs an envelope with a result, or a result");
  return {
    title: p.title?.trim() || provenance.script || "Untitled result",
    question: p.question?.trim() || undefined,
    result,
    provenance,
    config: { ...(p.hint ?? {}) },
  };
}

class BoardStore {
  board: Board;
  constructor(private file: string) {
    try {
      this.board = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      this.board = { version: 1, widgets: [] };
    }
  }

  create(input: Omit<Widget, "id" | "position" | "size" | "createdAt">): Widget {
    const size = { ...DEFAULT_SIZE };
    const widget: Widget = { ...input, id: randomUUID(), size, position: this.freeSpot(size), createdAt: new Date().toISOString() };
    this.board.widgets.push(widget);
    this.save();
    return widget;
  }

  duplicate(id: string): Widget {
    const src = this.get(id);
    const copy = structuredClone(src);
    return this.create({ ...copy, title: `${src.title} (copy)` });
  }

  update(id: string, patch: Record<string, unknown>): Widget {
    const w = this.get(id);
    if (patch.title !== undefined) {
      if (typeof patch.title !== "string" || !patch.title.trim()) throw new HttpError(400, "title must be a non-empty string");
      w.title = patch.title.trim();
    }
    // The description is stored as question. An empty string removes it.
    if (patch.question !== undefined) {
      if (typeof patch.question !== "string") throw new HttpError(400, "question (the description) must be a string");
      const q = patch.question.trim();
      if (q) w.question = q;
      else delete w.question;
    }
    if (patch.position !== undefined) {
      if (!isPoint(patch.position)) throw new HttpError(400, "position must be { x, y } numbers");
      w.position = patch.position;
    }
    if (patch.size !== undefined) {
      if (!isSize(patch.size) || patch.size.width < 320 || patch.size.height < 240) {
        throw new HttpError(400, "size must be { width, height } numbers, at least 320 by 240");
      }
      w.size = patch.size;
    }
    let config = w.config;
    if (patch.config && typeof patch.config === "object") config = patch.config as ChartConfig;
    if (patch.configPatch && typeof patch.configPatch === "object") {
      config = { ...config };
      for (const [k, v] of Object.entries(patch.configPatch as Record<string, unknown>)) {
        if (v === null) delete (config as any)[k];
        else (config as any)[k] = v;
      }
    }
    if (config !== w.config) {
      validateConfig(w, config);
      w.config = config;
    }
    this.save();
    return w;
  }

  // Swaps in a new result, from a later run of the same script, and keeps the title, description, layout and settings.
  // Highlighted categories that the new data no longer has are dropped and reported, and any other setting that no
  // longer fits refuses the update, unless resetConfig asks to infer the chart settings again (keeping the renderer and
  // its props).
  replaceResult(id: string, body: Record<string, unknown>): { widget: Widget; dropped: string[] } {
    const w = this.get(id);
    const input = toWidgetInput(body as PushPayload);
    const was = w.provenance.script, now = input.provenance.script;
    if (was && now && was !== now && !body.force) {
      throw new HttpError(409, `This widget shows the script ${was}, and the envelope is from ${now}. Push it as a new widget, or pass --force to replace the data anyway.`);
    }
    const candidate: Widget = { ...w, result: input.result };
    let config: ChartConfig = body.resetConfig
      ? { ...(w.config.renderer ? { renderer: w.config.renderer } : {}), ...(w.config.props ? { props: w.config.props } : {}) }
      : { ...w.config };
    let dropped: string[] = [];
    if (config.highlight?.length) {
      const datasets = findDatasets(input.result);
      const ds = datasets.find((d) => d.path === config.path) ?? defaultDataset(datasets);
      // A highlight names categories on the x axis. A table chart has none drawn, so its rows' x values count instead,
      // and a custom renderer may highlight a value from any column.
      let keep: Set<string> | undefined;
      if (config.renderer) keep = new Set(valuesOf(ds));
      else if (ds) {
        const model = buildChart(ds, { ...config, highlight: [] }, false);
        const x = model.config.x;
        keep = new Set(model.allCategories.length ? model.allCategories : x ? ds.rows.map((r) => String(r[x])) : []);
      }
      if (keep?.size) {
        dropped = config.highlight.filter((h) => !keep.has(h));
        config = { ...config, highlight: config.highlight.filter((h) => keep.has(h)) };
      }
    }
    try {
      validateConfig(candidate, config);
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      const advice = body.resetConfig
        ? "--reset keeps the custom renderer and its props, so fix those first, for example with nf-canvas set <id> --renderer none"
        : "Pass --reset to let the canvas infer them again, or fix the setting with nf-canvas set";
      throw new HttpError(409, `The new result does not fit this widget's settings: ${err.message}. ${advice}.`);
    }
    w.result = input.result;
    w.provenance = input.provenance;
    w.config = config;
    w.updatedAt = new Date().toISOString();
    if (typeof body.title === "string" && body.title.trim()) w.title = body.title.trim();
    if (typeof body.question === "string") {
      if (body.question.trim()) w.question = body.question.trim();
      else delete w.question;
    }
    this.save();
    return { widget: w, dropped };
  }

  remove(id: string): Widget {
    const w = this.get(id);
    this.board.widgets = this.board.widgets.filter((x) => x.id !== w.id);
    this.save();
    return w;
  }

  get(id: string): Widget {
    const ws = this.board.widgets;
    if (id === "last") {
      const last = [...ws].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
      if (!last) throw new HttpError(404, "The board has no widgets");
      return last;
    }
    const exact = ws.find((x) => x.id === id);
    if (exact) return exact;
    const matches = ws.filter((x) => x.id.startsWith(id));
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) throw new HttpError(409, `${id} matches ${matches.length} widgets; give more of the id`);
    throw new HttpError(404, `No widget ${id}; list them with nf-canvas list`);
  }

  // The first spot, row by row on a grid four widgets wide, where the new widget overlaps none on the board.
  private freeSpot(size: { width: number; height: number }) {
    const taken = this.board.widgets.map((w) => ({ x: w.position.x, y: w.position.y, w: w.size.width, h: w.size.height }));
    const overlaps = (x: number, y: number) =>
      taken.some((t) => x < t.x + t.w + GAP && x + size.width + GAP > t.x && y < t.y + t.h + GAP && y + size.height + GAP > t.y);
    for (let y = 0; ; y += GAP) {
      for (let col = 0; col < 4; col++) {
        const x = col * (DEFAULT_SIZE.width + GAP);
        if (!overlaps(x, y)) return { x, y };
      }
    }
  }

  // Writes to a temporary file and renames it, so a crash never leaves half a board.
  private save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.board, null, 2));
    renameSync(tmp, this.file);
  }
}

const isPoint = (v: unknown): v is { x: number; y: number } =>
  !!v && typeof (v as any).x === "number" && typeof (v as any).y === "number";
const isSize = (v: unknown): v is { width: number; height: number } =>
  !!v && typeof (v as any).width === "number" && typeof (v as any).height === "number";

// Reads a JSON body. It requires the application/json content type, which a web page on another origin cannot send
// to this server without a CORS preflight that the server never answers, so other sites cannot write to the board.
async function readJson(req: IncomingMessage): Promise<Record<string, any>> {
  if (!String(req.headers["content-type"] ?? "").startsWith("application/json")) {
    throw new HttpError(415, "Send the body as application/json");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, "The body is larger than 20 MB");
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "The body is not valid JSON");
  }
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

// The folders of custom widgets, built in first and yours last, set when the plugin is created. A widget of yours with
// the same name as a built-in one replaces it.
let rendererDirs: string[] = [];
const RENDERER_NAME = /^[a-z0-9][a-z0-9-]*$/;

function rendererMap(): Map<string, string> {
  const out = new Map<string, string>();
  for (const dir of rendererDirs) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) if (f.endsWith(".tsx") && !f.startsWith("_")) out.set(f.slice(0, -4), join(dir, f));
  }
  return out;
}
function rendererFiles(): string[] {
  return [...rendererMap().keys()].sort();
}

// Loads each widget file in the dev server's module runner, which compiles it as the browser would, so a file that
// does not compile or does not export a widget is reported here, before anyone opens the canvas.
async function listRenderers(dev: ViteDevServer | undefined) {
  const env = dev?.environments.ssr;
  const runner = env && isRunnableDevEnvironment(env) ? env.runner : undefined;
  const out = [];
  const files = rendererMap();
  for (const name of rendererFiles()) {
    const file = files.get(name)!;
    const entry: Record<string, unknown> = { name, file, builtIn: file.startsWith(rendererDirs[0]) };
    if (runner) {
      try {
        const mod: any = await runner.import(file);
        const def = mod.default;
        if (!def || typeof def.component !== "function") entry.error = "The file must default-export defineWidget({ name, description, component })";
        else if (def.name !== name) entry.error = `It declares name "${def.name}"; the name must equal the file name`;
        else Object.assign(entry, { description: def.description, defaults: def.defaults ?? {}, settings: typeof def.settings === "function" });
      } catch (err) {
        // Keep the compiler's message whole (it names the line and column), within reason.
        entry.error = (err instanceof Error ? err.message : String(err)).trim().slice(0, 1200);
      }
    }
    out.push(entry);
  }
  return out;
}

const CHART_TYPES: ChartType[] = ["bar", "bar-horizontal", "bar-stacked", "line", "area", "area-stacked", "scatter", "pie", "table"];
const AGGREGATES: Aggregate[] = ["sum", "avg", "min", "max", "count", "first"];
const SORTS = ["none", "x-asc", "x-desc", "value-asc", "value-desc"];
const HEX = /^#[0-9a-f]{6}$/i;

// Refuses a config that names a table or column the widget's result does not have, so a typo from the command line
// fails with the valid names instead of drawing an empty chart.
function validateConfig(w: Widget, c: ChartConfig) {
  const datasets = findDatasets(w.result);
  if (c.path !== undefined && !datasets.some((d) => d.path === c.path)) {
    throw new HttpError(400, `No table ${JSON.stringify(c.path)} in this result. Tables: ${datasets.map((d) => JSON.stringify(d.path)).join(", ")}`);
  }
  const ds = datasets.find((d) => d.path === c.path) ?? defaultDataset(datasets);
  const names = ds?.columns.map((col) => col.name) ?? [];
  const numeric = ds?.columns.filter((col) => col.kind === "number").map((col) => col.name) ?? [];
  const known = (field: string, v: string, list: string[]) => {
    if (!list.includes(v)) throw new HttpError(400, `${field}: no column ${JSON.stringify(v)} in table ${JSON.stringify(ds?.path ?? "")}. Columns: ${list.join(", ")}`);
  };
  if (c.x !== undefined) known("x", c.x, names);
  if (c.y !== undefined) {
    if (!Array.isArray(c.y) || c.y.length === 0) throw new HttpError(400, "y must be a list of one or more numeric columns");
    for (const y of c.y) known("y", y, numeric);
  }
  if (c.series !== undefined && c.series !== "") known("series", c.series, names);
  if (c.chart !== undefined && !CHART_TYPES.includes(c.chart)) throw new HttpError(400, `chart must be one of ${CHART_TYPES.join(", ")}`);
  if (c.aggregate !== undefined && !AGGREGATES.includes(c.aggregate)) throw new HttpError(400, `aggregate must be one of ${AGGREGATES.join(", ")}`);
  if (c.sort !== undefined && !SORTS.includes(c.sort)) throw new HttpError(400, `sort must be one of ${SORTS.join(", ")}`);
  if (c.renderer !== undefined) {
    if (typeof c.renderer !== "string" || !RENDERER_NAME.test(c.renderer) || !rendererFiles().includes(c.renderer)) {
      throw new HttpError(400, `renderer: no custom widget ${JSON.stringify(c.renderer)}. Write ~/.nf-canvas/widgets/<name>.tsx first. Custom widgets: ${rendererFiles().join(", ") || "(none yet)"}`);
    }
  }
  if (c.props !== undefined && (!c.props || typeof c.props !== "object" || Array.isArray(c.props))) {
    throw new HttpError(400, "props must be a JSON object");
  }
  for (const [k, v] of Object.entries(c.colors ?? {})) if (!HEX.test(v)) throw new HttpError(400, `colors.${k} must be a hex color such as #257de0`);
  if (c.highlight !== undefined && (!Array.isArray(c.highlight) || c.highlight.some((h) => typeof h !== "string"))) {
    throw new HttpError(400, "highlight must be a list of category values");
  }
  for (const k of ["legend", "labels", "smooth", "zeroBased"] as const) {
    if (c[k] !== undefined && typeof c[k] !== "boolean") throw new HttpError(400, `${k} must be true or false`);
  }
  // A highlight names categories on the drawn axis and a color names a series, and both depend on the rest of the
  // config, so they are checked last. A pie's colors name its slices.
  const model = ds ? buildChart(ds, c, false) : undefined;
  const colorKeys = Object.keys(c.colors ?? {});
  if (model && colorKeys.length && !c.renderer) {
    const names = model.config.chart === "pie" ? model.categories : model.series.map((x) => x.key);
    const unknown = colorKeys.filter((k) => !names.includes(k));
    if (unknown.length && names.length) {
      throw new HttpError(400, `colors: no series ${unknown.map((u) => JSON.stringify(u)).join(", ")}. Series: ${names.slice(0, 40).join(", ")}`);
    }
  }
  if (c.renderer && c.highlight?.length) {
    const values = new Set(valuesOf(ds));
    const unknown = c.highlight.filter((h) => !values.has(h));
    if (unknown.length && values.size) throw new HttpError(400, `highlight: no value ${unknown.map((u) => JSON.stringify(u)).join(", ")} in any column of table ${JSON.stringify(ds?.path ?? "")}`);
  } else if (model && c.highlight?.length) {
    const cats = model.allCategories;
    const unknown = c.highlight.filter((h) => !cats.includes(h));
    if (unknown.length && cats.length) {
      const shown = cats.length > 40 ? `${cats.slice(0, 40).join(", ")}, … (${cats.length} in all)` : cats.join(", ");
      throw new HttpError(400, `highlight: no category ${unknown.map((u) => JSON.stringify(u)).join(", ")} on the x axis. Categories: ${shown}`);
    }
  }
}

// Every value in a table, as strings. A custom widget may highlight values of any column, not only the x axis.
function valuesOf(ds: ReturnType<typeof defaultDataset>): string[] {
  const out = new Set<string>();
  for (const row of ds?.rows ?? []) for (const v of Object.values(row)) if (v !== null && typeof v !== "object") out.add(String(v));
  return [...out];
}

// A widget without a chart type or table in its config draws the ones the canvas infers, so the summary reports those.
function summary(w: Widget) {
  const datasets = findDatasets(w.result);
  const ds = datasets.find((d) => d.path === w.config.path) ?? defaultDataset(datasets);
  return {
    id: w.id,
    title: w.title,
    question: w.question,
    runId: w.provenance.runId,
    script: w.provenance.script,
    chart: w.config.renderer ? `custom:${w.config.renderer}` : w.config.chart ?? (ds ? buildChart(ds, w.config, false).config.chart : "table"),
    renderer: w.config.renderer,
    path: ds?.path ?? "",
    position: w.position,
    size: w.size,
    createdAt: w.createdAt,
  };
}

// One widget's stored settings, what the canvas actually draws once missing settings are inferred, and every table in
// its result with its columns, so a caller can pick valid names.
function detail(w: Widget) {
  const datasets = findDatasets(w.result);
  const ds = datasets.find((d) => d.path === w.config.path) ?? defaultDataset(datasets);
  const model = ds ? buildChart(ds, w.config, false) : undefined;
  return {
    ...summary(w),
    warnings: w.provenance.warnings ?? [],
    config: w.config,
    effective: model && {
      path: ds!.path,
      chart: model.config.chart,
      x: model.config.x,
      y: model.config.y,
      series: model.config.series ?? null,
      aggregate: model.config.aggregate,
      sort: model.config.sort,
      seriesColors: Object.fromEntries(model.series.map((s) => [s.key, s.color])),
      categories: model.categories,
    },
    tables: datasets.map((d) => ({ path: d.path, rows: d.rows.length, columns: d.columns.map((c) => `${c.name}:${c.kind}`) })),
  };
}
