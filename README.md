# nf canvas

nf canvas turns the results of NormalForm (`nf`) runs into widgets on an infinite canvas. Each widget is an interactive chart with the rows behind it, the raw result, and the run it came from, so a chart always shows its evidence. You pipe a run's envelope to the canvas from the terminal, and the widget appears in every open browser tab. From there you can change the chart in the browser or with the `nf-canvas` command, which can do everything the browser can.

## Start it

nf canvas needs Node.js 20.19 or later (or 22.12 or later) and the `nf` command for the results it draws. Install it once, then start it from any folder:

```bash
npm install && npm link     # in this folder; npm link puts nf-canvas on your PATH
nf-canvas start             # runs in the background at http://127.0.0.1:5199
nf-canvas stop
```

The server listens on 127.0.0.1 only, because the board holds database rows.

## Where your things live

There is one board for everything you do, kept outside the app so that reinstalling or upgrading nf-canvas never touches it:

| Path | What it holds |
|---|---|
| `~/.nf-canvas/board.json` | Every widget, with its data, layout and settings. Widgets survive restarts, and a push that arrives while no tab is open is kept |
| `~/.nf-canvas/widgets/` | Your custom widgets, available from every workspace |
| `~/.nf-canvas/canvas-<port>.log` | The output of the canvas that `nf-canvas start` started |
| `widgets/` in this folder | The widgets that ship with nf-canvas. One of yours with the same name replaces it |

`NF_CANVAS_HOME` moves the home folder, `NF_CANVAS_BOARD` names a different board file, and `--port` (or `NF_CANVAS_PORT`) runs the canvas on another port. The command finds a canvas on another port through `NF_CANVAS_URL`. An earlier version kept the board in `data/board.json` inside the app; the first start copies it to the home folder and leaves the old file in place.

`npm run dev` in this folder still starts the canvas in the foreground, which is handy while you work on the app itself.

## Push a result

Run nf with `-q`, so that only the envelope reaches the pipe, and push it:

```bash
nf run --script quarterly-spend-trend -q \
  | nf-canvas push --title "Spend by quarter" --question "How did spend move quarter over quarter?"

nf runs show run_f692bd5ceb8a | nf-canvas push       # an earlier run
```

`push` refuses an envelope from a failed run. The widget keeps the run id, the script name, the warnings and every statement from the evidence, and shows them in its Source tab.

The canvas finds the tables inside a result on its own. A list of rows is one table. A record of lists such as `byRegion: { North: [...], ... }` becomes one table with a `group` column. A list whose rows hold lists, such as `quarters[].items`, also becomes a flat table that carries the outer row's fields. A decimal that nf sends as a string, such as `"1824050.66"`, counts as a number for charting, and the Data tab shows it exactly as it arrived.

## Change a widget from the command line

```bash
nf-canvas list                                   # ids, titles, charts, tables, layout
nf-canvas show last                              # settings, what it draws, tables and columns
nf-canvas set last --path "quarters[].items" --x sku --y units --chart bar-horizontal --sort value-desc
nf-canvas set 5060 --series group --color North=#6a4ce2 --highlight 2025-Q1,2025-Q2
nf-canvas set 5060 --position 0,480 --size 800,500 --title "Net spend by region" --description "Which region grew?"
nf-canvas set 5060 --renderer kpi-tiles --prop headline=sum    # draw it with a custom widget
nf-canvas renderers                              # the custom widgets, or why one does not load
nf run --script quarterly-spend-trend -q | nf-canvas update 5060   # new data, same widget and settings
nf-canvas duplicate 5060
nf-canvas delete 9c12
```

`nf-canvas --help` lists every option: chart type, table, x, y, series, aggregation, sort, colors, highlight, labels, legend, smoothing, a zero-based axis, title, description, position, size, and a custom renderer with its props. A widget id can be shortened to any unique prefix, and `last` means the newest widget. The server checks every change against the widget's data and refuses a table, column or highlight that does not exist, and the refusal lists the valid names.

## In the browser

The canvas has two interaction modes, as in Excalidraw, which the bar at the top switches between:

| Tool | Key | What a drag does |
|---|---|---|
| Selection | V or 1 | Moves a widget by its header, resizes a selected widget from its corners, and on the background draws a box that selects every widget inside it. The middle or right mouse button pans |
| Hand | H or 2, or hold Space | Pans the canvas from anywhere, over widgets and charts too |
| Lock | Q | Toggles a lock on the layout. While it is on, widgets cannot be moved, resized or deleted, and charts, tabs and the inspector still work |

The keys do nothing while you type in a field, and the canvas remembers the tool and the lock between visits.

- In either mode, scrolling pans the canvas (two fingers on a trackpad move it in any direction), and pinching or ⌘/Ctrl with scroll zooms.
- Double-click a widget's title or description to edit it, or edit both at the top of the inspector.
- Select a widget to open the inspector, where you can change the chart type, fields, aggregation, order, colors, labels, legend and highlight.
- Click a bar, point or slice to highlight its category. The Chart + data tab links the chart and its rows, so hovering a row shows its point.
- Each widget has a PNG and a CSV download, a duplicate button and a delete button. Pressing Delete or Backspace removes the selected widgets, unless the layout is locked.

## Custom widgets

When no built-in chart fits, a widget can be drawn by a React component of your own in `~/.nf-canvas/widgets/<name>.tsx`. A custom widget can sit inside the canvas's card or draw the whole card itself, with its own styles. [WIDGETS.md](WIDGETS.md) explains how to write one, what data and helpers it receives, and the rules that keep it working on the canvas. The canvas reloads a widget in every open tab when its file changes, and `nf-canvas check` type-checks your widgets. Two examples ship in `widgets/`: `kpi-tiles` and `ledger`, a frameless print-styled card.

## Use it with Claude Code

The `skills/nf-canvas` folder is a Claude Code skill. It tells Claude to push the run that answers a question, to fix the chart with `nf-canvas set`, and to write a custom widget when no built-in chart fits. Link it into your skills folder to use it in every project:

```bash
ln -s "$PWD/skills/nf-canvas" ~/.claude/skills/nf-canvas
```

To use it in one project only, link it into that project's `.claude/skills/` folder instead. The skill expects `nf-canvas` on PATH, which `npm link` provides, and works alongside the normalform skill that ships with nf.

## Repository layout

| Path | What it holds |
|---|---|
| `bin/nf-canvas.mjs` | The command line |
| `server/api.ts` | The board API, a Vite plugin that stores the board and streams changes to open tabs |
| `server/home.ts` | Where the board and your widgets live, and the one-time move of an older board |
| `src/` | The browser app: the canvas, widgets, inspector and built-in charts |
| `src/sdk.tsx` | The SDK that custom widgets import as `nf-canvas/sdk` |
| `widgets/` | The custom widgets that ship with nf canvas |
| `skills/nf-canvas/` | The Claude Code skill |
| `WIDGETS.md` | How to write a custom widget |

Run `npm run typecheck` before you commit a change to the app, and `npm run build` to check that it builds.

## API

The command and the browser both use this API, which the Vite dev and preview servers mount. `:id` accepts a unique prefix or `last`.

| Method and path | What it does |
|---|---|
| `GET /api/board` | Returns the whole board, results included |
| `GET /api/widgets` | Returns a summary of each widget |
| `GET /api/widgets/:id` | Returns the settings, the effective chart, and the tables and columns |
| `POST /api/widgets` | Creates a widget from `{ title, question, envelope \| result, hint }`, or copies one from `{ duplicateOf }` |
| `PUT /api/widgets/:id/result` | Replaces a widget's result from `{ envelope \| result, title?, question?, resetConfig?, force? }` and keeps its layout and settings. It drops highlights the new data lacks, and refuses (409) a result the settings no longer fit or an envelope from a different script than the widget's unless `force` is set |
| `PATCH /api/widgets/:id` | Changes `title`, `question` (the description; an empty string removes it), `position`, `size`, `config` (replaces it) or `configPatch` (merges into it, where `null` removes a setting) |
| `GET /api/renderers` | Lists the custom widgets, each with its description and defaults, or the error loading it |
| `DELETE /api/widgets/:id` | Removes a widget |
| `GET /api/events` | Streams `created`, `updated` and `deleted` events |

Every request with a body must send `content-type: application/json`. A page on another site can't send that type without a CORS preflight, which this server never answers, so other sites can't write to the board.
