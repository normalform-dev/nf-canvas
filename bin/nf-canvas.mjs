#!/usr/bin/env node
// The command line for nf canvas. Everything the browser can change, this can change too, through the same board
// API, so every open tab shows the change at once.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

// The app's own folder, and your home folder for the board and custom widgets (server/home.ts uses the same rule).
const APP = fileURLToPath(new URL("..", import.meta.url));
const HOME = process.env.NF_CANVAS_HOME ?? join(homedir(), ".nf-canvas");

const BASE = (process.env.NF_CANVAS_URL ?? "http://127.0.0.1:5199").replace(/\/$/, "");

const USAGE = `nf-canvas: push nf results to the canvas and change its widgets.

Commands:
  start [--port n]       Start the canvas in the background (default port 5199) and print where things live
  stop                   Stop the canvas that start started
  check                  Type-check your custom widgets in ~/.nf-canvas/widgets
  push [chart options] [--title t] [--description d] [--raw]
                         Read an nf envelope on stdin and add it as a widget
  update <id> [--reset] [--raw] [--title t] [--description d]
                         Read an nf envelope on stdin and replace that widget's data with it, keeping its title,
                         description, layout and settings. Run the same script again to refresh a widget:
                           nf run --script <name> -q | nf-canvas update <id>
                         Highlights the new data lacks are dropped; --reset infers the chart settings again when
                         the new result no longer fits them. It refuses an envelope from a different script than
                         the widget's unless you pass --force
  list [--json]          List the widgets with their ids
  show <id>              Print a widget's settings, what it draws, and the tables and columns it can use
  set <id> [options]     Change a widget (any option below)
  duplicate <id>         Copy a widget, settings included
  delete <id>            Remove a widget
  renderers [--json]     List the custom widgets in widgets/*.tsx, with any error loading them (see WIDGETS.md)

<id> is a widget id, a unique prefix of one (as list prints), or "last" for the newest widget.

Chart options (push and set):
  --chart <type>         bar, bar-horizontal, bar-stacked, line, area, area-stacked, scatter, pie, table
  --path <path>          The table in the result to draw, such as byRegion or quarters[].items (show lists them)
  --x <column>           The category column
  --y <a,b>              The measure columns, comma-separated
  --series <column|none> Split the measure into one series per value of a column, or none
  --aggregate <how>      sum, avg, min, max, count or first, for rows that share a category
  --sort <order>         none, x-asc, x-desc, value-asc or value-desc
  --color <series=#hex>  Set one series' color; repeat for more
  --reset-colors         Return every series to the palette
  --highlight <a,b>      Highlight exactly these categories
  --add-highlight <a,b>  Add categories to the highlight (repeatable)
  --remove-highlight <a,b>
                         Take categories out of the highlight (repeatable)
  --clear-highlight      Highlight nothing
  --labels | --no-labels         Value labels on the marks
  --legend | --no-legend
  --smooth | --no-smooth         Smooth lines (line and area charts)
  --zero | --no-zero             Start the value axis at zero (line and area charts)
  --reset                Forget every chart setting, so the canvas infers them again (set only)

Custom widget options (push and set):
  --renderer <name|none> Draw the widget with widgets/<name>.tsx instead of the built-in chart; none returns to it
  --props <json>         Replace the custom widget's props with this JSON object
  --prop <key=value>     Set one prop; the value is read as JSON when it parses (3, true, ["a"]) and as text
                         otherwise; key=null removes it. Repeat for more

Widget options:
  --title <text>         The widget's title (push and set)
  --description <text>   The line under the title, such as the question the widget answers (push and set);
                         --question is the same option, and --description "" removes it
  --position <x,y>       Move it on the canvas (set only)
  --size <w,h>           Resize it, at least 320,240 (set only)

Where things live: the board is ~/.nf-canvas/board.json and your custom widgets are ~/.nf-canvas/widgets/*.tsx,
outside the app, so reinstalling or upgrading nf-canvas keeps them. Widgets that ship with the app sit in its
widgets/ folder; one of yours with the same name replaces it.

Environment: NF_CANVAS_URL (default http://127.0.0.1:5199), NF_CANVAS_HOME (default ~/.nf-canvas),
NF_CANVAS_BOARD (a board file other than the home folder's board.json)`;

const OPTIONS = {
  chart: { type: "string" }, path: { type: "string" }, x: { type: "string" }, y: { type: "string" },
  series: { type: "string" }, aggregate: { type: "string" }, sort: { type: "string" },
  color: { type: "string", multiple: true }, "reset-colors": { type: "boolean" },
  highlight: { type: "string" }, "add-highlight": { type: "string", multiple: true }, "remove-highlight": { type: "string", multiple: true },
  "clear-highlight": { type: "boolean" },
  labels: { type: "boolean" }, "no-labels": { type: "boolean" },
  legend: { type: "boolean" }, "no-legend": { type: "boolean" },
  smooth: { type: "boolean" }, "no-smooth": { type: "boolean" },
  zero: { type: "boolean" }, "no-zero": { type: "boolean" },
  reset: { type: "boolean" }, force: { type: "boolean" },
  renderer: { type: "string" }, props: { type: "string" }, prop: { type: "string", multiple: true },
  title: { type: "string" }, description: { type: "string" }, question: { type: "string" }, position: { type: "string" }, size: { type: "string" },
  port: { type: "string" },
  raw: { type: "boolean" }, json: { type: "boolean" }, help: { type: "boolean", short: "h" },
};

let parsed;
try {
  parsed = parseArgs({ options: OPTIONS, allowPositionals: true });
} catch (err) {
  fail(`${err.message}\n\nRun nf-canvas --help for the options.`, 2);
}
const { values: o, positionals } = parsed;
const [command, id] = positionals;
if (o.help || !command) { console.log(USAGE); process.exit(command || o.help ? 0 : 2); }

const commands = { start, stop, check, push, update, list, show, set, duplicate, delete: remove, renderers };
if (!commands[command]) fail(`Unknown command ${command}.\n\n${USAGE}`, 2);
await commands[command]();

async function start() {
  const port = o.port ?? process.env.NF_CANVAS_PORT ?? (o.port === undefined && process.env.NF_CANVAS_URL ? new URL(BASE).port : "5199");
  const url = `http://127.0.0.1:${port}`;
  if (await alive(url)) return console.log(`The canvas is already running at ${url}.\n${where()}`);
  mkdirSync(HOME, { recursive: true });
  const log = join(HOME, `canvas-${port}.log`);
  const out = openSync(log, "a");
  const vite = join(APP, "node_modules", "vite", "bin", "vite.js");
  if (!existsSync(vite)) fail(`The app's dependencies are missing. Run npm install in ${APP} first.`, 3);
  const child = spawn(process.execPath, [vite, "--logLevel", "warn"], {
    cwd: APP,
    detached: true,
    stdio: ["ignore", out, out],
    env: { ...process.env, NF_CANVAS_PORT: String(port), VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" },
  });
  child.unref();
  writeFileSync(pidFile(port), String(child.pid));
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await alive(url)) return console.log(`Started the canvas at ${url}.\n${where()}\nLog: ${log}. Stop it with nf-canvas stop${port === "5199" ? "" : ` --port ${port}`}.`);
  }
  fail(`The canvas did not answer at ${url} within 15 seconds. Read ${log} for the reason.`, 1);
}

async function stop() {
  const port = o.port ?? (process.env.NF_CANVAS_URL ? new URL(BASE).port : "5199");
  const file = pidFile(port);
  if (!existsSync(file)) fail(`No canvas started by nf-canvas start is running on port ${port}. A canvas started another way (npm run dev) stops with Ctrl+C where it runs.`, 1);
  const pid = Number(readFileSync(file, "utf8"));
  try { process.kill(pid); } catch { /* it has already exited */ }
  rmSync(file, { force: true });
  console.log(`Stopped the canvas on port ${port}.`);
}

function check() {
  const tsconfig = join(HOME, "tsconfig.json");
  if (!existsSync(tsconfig)) fail("Start the canvas once (nf-canvas start), which sets up ~/.nf-canvas, then run check again.", 2);
  const tsc = join(APP, "node_modules", ".bin", "tsc");
  const r = spawnSync(tsc, ["--noEmit", "-p", tsconfig], { stdio: "inherit" });
  if (r.status === 0) console.log(`Your widgets in ${join(HOME, "widgets")} type-check.`);
  process.exit(r.status ?? 1);
}

function where() {
  return `Board: ${process.env.NF_CANVAS_BOARD ?? join(HOME, "board.json")}\nYour widgets: ${join(HOME, "widgets")}`;
}
function pidFile(port) { return join(HOME, `canvas-${port}.pid`); }
async function alive(url) {
  try { return (await fetch(`${url}/api/widgets`)).ok; } catch { return false; }
}

// Reads the envelope (or, with --raw, a bare result) on stdin and refuses a run that failed.
async function readEnvelope(verb) {
  if (process.stdin.isTTY) fail(`Pipe an nf envelope into nf-canvas ${verb}, for example: nf run --script <name> -q | nf-canvas ${verb}${verb === "update" ? " <id>" : ""}`, 2);
  const text = await readStdin();
  let doc;
  try { doc = JSON.parse(text); } catch {
    fail("stdin is not JSON. Pipe the envelope that nf run or nf runs show prints, and run nf with -q so progress stays on stderr.", 2);
  }
  if (!o.raw) {
    if (typeof doc !== "object" || doc === null || !("ok" in doc)) fail(`stdin is not an nf envelope (it has no ok field). Pass --raw to ${verb} with a bare result.`, 2);
    if (doc.ok !== true) {
      const e = doc.error ?? {};
      fail(`The run failed with ${e.code ?? "an error"}: ${e.message ?? ""}\nNothing changed on the canvas. ${e.next ?? ""}`.trim(), 1);
    }
  }
  return doc;
}

async function update() {
  needId();
  const allowed = new Set(["title", "description", "question", "reset", "raw", "force", "help"]);
  const extra = Object.keys(o).filter((k) => !allowed.has(k));
  if (extra.length) fail(`update replaces the data only and takes --title, --description, --reset, --raw and --force. Change ${extra.map((k) => `--${k}`).join(", ")} with nf-canvas set <id> afterwards.`, 2);
  const doc = await readEnvelope("update");
  const body = { title: o.title, question: description(), resetConfig: !!o.reset, force: !!o.force, ...(o.raw ? { result: doc } : { envelope: doc }) };
  const reply = await api("PUT", `/api/widgets/${id}/result`, body);
  const w = reply.widget;
  const dropped = reply.droppedHighlight?.length ? ` Dropped highlight ${reply.droppedHighlight.join(", ")}, which the new data does not have.` : "";
  const warn = !o.raw && doc.warnings?.length ? ` The run has ${doc.warnings.length} warning(s), shown on the widget.` : "";
  console.log(`Updated the data of "${w.title}" (${w.id.slice(0, 8)})${o.raw ? "" : ` from ${doc.run?.id ?? "an unknown run"}`}.${dropped}${warn}`);
}

async function push() {
  const doc = await readEnvelope("push");
  const config = configPatch({});
  for (const k of Object.keys(config)) if (config[k] === null) delete config[k];
  const body = { title: o.title, question: description(), hint: config, ...(o.raw ? { result: doc } : { envelope: doc }) };
  const reply = await api("POST", "/api/widgets", body);
  const warn = !o.raw && doc.warnings?.length ? `, with ${doc.warnings.length} warning(s) shown on the widget` : "";
  console.log(`Pushed "${reply.title}"${o.raw ? "" : ` from ${doc.run?.id ?? "an unknown run"}`}${warn}. Widget ${reply.id.slice(0, 8)}.`);
}

async function list() {
  const widgets = await api("GET", "/api/widgets");
  if (o.json) return console.log(JSON.stringify(widgets, null, 2));
  if (!widgets.length) return console.log("The board has no widgets. Push one with nf run ... -q | nf-canvas push");
  const rows = widgets.map((w) => [
    w.id.slice(0, 8), w.title, w.chart, w.path || "(result)", `${w.position.x},${w.position.y}`, `${w.size.width}x${w.size.height}`, w.runId ?? "-",
  ]);
  table(["ID", "TITLE", "CHART", "TABLE", "POSITION", "SIZE", "RUN"], rows);
}

async function renderers() {
  const list = await api("GET", "/api/renderers");
  if (o.json) return console.log(JSON.stringify(list, null, 2));
  console.log(`Your widgets: ${join(HOME, "widgets")}  (built-in widgets: ${join(APP, "widgets")})\n`);
  if (!list.length) return console.log(`No custom widgets yet. Write ${join(HOME, "widgets")}/<name>.tsx as ${join(APP, "WIDGETS.md")} describes.`);
  for (const r of list) {
    console.log(`${r.name}${r.builtIn ? "  (built in)" : ""}${r.error ? "  FAILED TO LOAD" : ""}`);
    const text = r.error ?? r.description ?? "(the preview server lists names only; run npm run dev to check each file)";
    console.log(text.split("\n").map((l) => `  ${l}`).join("\n"));
    if (r.defaults && Object.keys(r.defaults).length) console.log(`  defaults: ${JSON.stringify(r.defaults)}`);
  }
}

async function show() {
  needId();
  console.log(JSON.stringify(await api("GET", `/api/widgets/${id}`), null, 2));
}

async function set() {
  needId();
  const patch = {};
  if (o.title !== undefined) patch.title = o.title;
  if (description() !== undefined) patch.question = description();
  if (o.position !== undefined) {
    const [x, y] = pair(o.position, "--position", "x,y");
    patch.position = { x, y };
  }
  if (o.size !== undefined) {
    const [width, height] = pair(o.size, "--size", "width,height");
    patch.size = { width, height };
  }
  let current;
  if (o["add-highlight"] || o["remove-highlight"] || o.color || o.prop || o.path !== undefined) current = await api("GET", `/api/widgets/${id}`);
  const config = o.reset ? null : configPatch(current?.config ?? {}, current?.effective?.path);
  if (o.reset) patch.config = {};
  else if (Object.keys(config).length) patch.configPatch = config;
  if (!Object.keys(patch).length) fail("Nothing to change. Run nf-canvas --help for the options.", 2);
  const reply = await api("PATCH", `/api/widgets/${id}`, patch);
  const w = reply.widget;
  const e = w.effective;
  if (w.config.renderer) return console.log(`Updated "${w.title}" (${w.id.slice(0, 8)}). Drawn by the custom widget ${w.config.renderer} with props ${JSON.stringify(w.config.props ?? {})}.`);
  console.log(`Updated "${w.title}" (${w.id.slice(0, 8)}).` + (e ? ` Draws ${e.chart} of ${e.y.join(", ")} by ${e.x}${e.series ? ` split by ${e.series}` : ""} from ${e.path || "result"}.` : ""));
}

async function duplicate() {
  needId();
  const reply = await api("POST", "/api/widgets", { duplicateOf: id });
  console.log(`Duplicated as "${reply.title}". Widget ${reply.id.slice(0, 8)}.`);
}

async function remove() {
  needId();
  const reply = await api("DELETE", `/api/widgets/${id}`);
  console.log(`Deleted "${reply.title}" (${reply.id.slice(0, 8)}).`);
}

// Turns the chart options into a config patch, where null removes a setting so the canvas infers it again. current is
// the widget's stored config, which --color and --add-highlight build on.
function configPatch(current, drawnPath) {
  const c = {};
  if (o.chart !== undefined) c.chart = o.chart;
  // A new table has other columns, so its column choices start over; naming the table already drawn changes nothing.
  if (o.path !== undefined) {
    c.path = o.path;
    if (o.path !== (current.path ?? drawnPath)) Object.assign(c, { x: null, y: null, series: null, highlight: null, colors: null });
  }
  if (o.x !== undefined) c.x = o.x;
  if (o.y !== undefined) c.y = splitList(o.y);
  if (o.series !== undefined) c.series = o.series === "none" ? "" : o.series;
  if (o.aggregate !== undefined) c.aggregate = o.aggregate;
  if (o.sort !== undefined) c.sort = o.sort;
  if (o["reset-colors"]) c.colors = null;
  if (o.color) {
    // After a table change (colors: null above) the old series names no longer apply.
    const colors = { ...(o["reset-colors"] || "colors" in c ? {} : current.colors ?? {}) };
    for (const kv of o.color) {
      const at = kv.lastIndexOf("=");
      if (at < 1) fail(`--color takes series=#hex, such as --color North=#257de0; got ${kv}`, 2);
      colors[kv.slice(0, at)] = kv.slice(at + 1);
    }
    c.colors = colors;
  }
  if (o["clear-highlight"]) c.highlight = [];
  if (o.highlight !== undefined) c.highlight = splitList(o.highlight);
  if (o["add-highlight"] || o["remove-highlight"]) {
    const h = new Set("highlight" in c ? c.highlight ?? [] : current.highlight ?? []);
    for (const v of splitList((o["add-highlight"] ?? []).join(","))) h.add(v);
    for (const v of splitList((o["remove-highlight"] ?? []).join(","))) h.delete(v);
    c.highlight = [...h];
  }
  for (const k of ["labels", "legend", "smooth"]) {
    if (o[k]) c[k] = true;
    if (o[`no-${k}`]) c[k] = false;
  }
  if (o.renderer !== undefined) c.renderer = o.renderer === "none" ? null : o.renderer;
  if (o.props !== undefined) {
    try { c.props = JSON.parse(o.props); } catch (err) { fail(`--props must be a JSON object: ${err.message}`, 2); }
    if (!c.props || typeof c.props !== "object" || Array.isArray(c.props)) fail("--props must be a JSON object, such as '{\"metric\":\"gross\"}'", 2);
  }
  if (o.prop) {
    const props = { ...(c.props ?? current.props ?? {}) };
    for (const kv of o.prop) {
      const at = kv.indexOf("=");
      if (at < 1) fail(`--prop takes key=value, such as --prop columns=3; got ${kv}`, 2);
      const key = kv.slice(0, at), raw = kv.slice(at + 1);
      let value;
      try { value = JSON.parse(raw); } catch { value = raw; }
      if (value === null) delete props[key];
      else props[key] = value;
    }
    c.props = props;
  }
  if (o.zero) c.zeroBased = true;
  if (o["no-zero"]) c.zeroBased = false;
  return c;
}

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(BASE + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    fail(`The canvas is not running at ${BASE}. Start it with nf-canvas start.`, 3);
  }
  const reply = await res.json().catch(() => ({}));
  if (!res.ok) {
    fail(`The canvas refused the request (${res.status}): ${reply.error ?? "no reason given"}`, 1);
  }
  return reply;
}

// The description is stored as the widget's question, so either option sets it. Giving both with different text is
// a mistake rather than a choice.
function description() {
  if (o.description !== undefined && o.question !== undefined && o.description !== o.question) {
    fail("--description and --question set the same thing; give one of them.", 2);
  }
  return o.description ?? o.question;
}

function needId() {
  if (!id) fail(`nf-canvas ${command} needs a widget id: run nf-canvas list, or use "last" for the newest widget.`, 2);
}
function splitList(s) { return s.split(",").map((v) => v.trim()).filter(Boolean); }
function pair(s, flag, shape) {
  const n = s.split(",").map(Number);
  if (n.length !== 2 || n.some((v) => !Number.isFinite(v))) fail(`${flag} takes ${shape} as two numbers, such as ${flag} 0,480; got ${s}`, 2);
  return n;
}
function table(head, rows) {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const line = (r) => r.map((v, i) => String(v).padEnd(w[i])).join("  ").trimEnd();
  console.log([line(head), ...rows.map(line)].join("\n"));
}
async function readStdin() {
  let s = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) s += chunk;
  return s;
}
function fail(message, code) {
  console.error(message);
  process.exit(code);
}
