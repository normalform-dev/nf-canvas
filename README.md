# nf canvas

nf canvas is a tool that draws JSON data as interactive charts on a canvas in your browser. It accepts any JSON data, such as the output of a script or an API. It is also built as a companion to NormalForm (`nf`), so a chart made from an `nf` run shows the SQL and rows that produced it. You can change each chart in the browser or with the `nf-canvas` command.

![A board with four widgets: three charts from nf runs and one from raw JSON](docs/images/board.png)

## Start it

nf canvas requires Node.js 20.19 or later, or 22.12 or later. Charting `nf` runs also requires the `nf` command. You install nf canvas once and can then start it from any folder:

```bash
npm install && npm link     # in this folder; npm link puts nf-canvas on your PATH
nf-canvas start             # runs in the background at http://127.0.0.1:5199
nf-canvas stop
```

The server listens only on 127.0.0.1, because the board holds database rows.

## Where your things live

nf canvas keeps a single board for all of your widgets. The board lives outside the app folder, so reinstalling or upgrading nf canvas does not change it:

| Path | What it holds |
|---|---|
| `~/.nf-canvas/board.json` | Every widget, with its data, layout and settings. Widgets survive restarts, and a push that arrives while no tab is open is kept |
| `~/.nf-canvas/widgets/` | Your custom widgets, available from every workspace |
| `~/.nf-canvas/canvas-<port>.log` | The output of the canvas that `nf-canvas start` started |
| `widgets/` in this folder | The widgets that ship with nf-canvas. One of yours with the same name replaces it |

These settings change where nf canvas keeps its files and which port it uses:

- `NF_CANVAS_HOME` sets the home folder.
- `NF_CANVAS_BOARD` sets the board file.
- `--port` or `NF_CANVAS_PORT` sets the port the canvas runs on.
- `NF_CANVAS_URL` tells the `nf-canvas` command where to find a canvas that runs on another port.

Earlier versions kept the board in `data/board.json` inside the app folder. The first start copies that file to the home folder and leaves the original in place.

`npm run dev` starts the canvas in the foreground. This is useful when you work on the app itself.

## Push a result

The `push` command adds the result of an `nf` run to the canvas as a new widget. Run `nf` with `-q` so that only the result envelope reaches the pipe:

```bash
nf run --script quarterly-spend-trend -q \
  | nf-canvas push --title "Spend by quarter" --question "How did spend move quarter over quarter?"

nf runs show run_f692bd5ceb8a | nf-canvas push       # an earlier run
```

`push` rejects the envelope of a failed run. A widget made from an `nf` run stores the run id, the script name, the warnings and every SQL statement from the evidence. The widget's Source tab shows these details.

The canvas finds the tables inside a result automatically. A table can be a list of rows, a record of lists such as `byRegion`, or a list nested inside rows such as `quarters[].items`.

## Push any JSON

nf canvas does not require `nf`. The `--raw` option tells `push` and `update` to treat the JSON on stdin as the result itself. The canvas then finds the tables in that JSON in the same way it does for an `nf` result:

```bash
echo '[
  {"service": "api",     "p50": 42,  "p95": 180},
  {"service": "auth",    "p50": 18,  "p95": 64},
  {"service": "billing", "p50": 75,  "p95": 310},
  {"service": "search",  "p50": 120, "p95": 460},
  {"service": "web",     "p50": 35,  "p95": 140}
]' | nf-canvas push --raw --y p50,p95 --title "Latency by service" --description "Milliseconds at p50 and p95"
```

The canvas chooses `service` as the category automatically. The `--y` option charts both percentiles:

![The canvas with the widget drawn from the raw JSON above selected, and its settings in the side panel](docs/images/raw-json-widget.png)

Raw JSON has no `nf` run behind it, so the widget's Source tab is empty. `update` also has no script name to compare the new data against.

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

`nf-canvas --help` lists every option. You can refer to a widget by any unique prefix of its id, or by `last` for the newest widget. The server checks every change against the widget's data. It rejects a table, column or highlight that does not exist, and the error lists the valid names.

## In the browser

The toolbar at the top of the canvas has three tools. They work like the tools in Excalidraw:

| Tool | Key | What a drag does |
|---|---|---|
| Selection | V or 1 | Moves a widget by its header, resizes a selected widget from its corners, and on the background draws a box that selects every widget inside it. The middle or right mouse button pans |
| Hand | H or 2, or hold Space | Pans the canvas from anywhere, over widgets and charts too |
| Lock | Q | Toggles a lock on the layout. While it is on, widgets cannot be moved, resized or deleted, and charts, tabs and the inspector still work |

The shortcut keys are ignored while you type in a field. The canvas remembers the selected tool and the lock between visits.

- Scrolling pans the canvas, and pinching or scrolling with ⌘/Ctrl zooms.
- Selecting a widget opens the inspector, a side panel that edits the chart type, fields, aggregation, order, colors, labels, legend and highlight.
- Double-clicking a widget's title or description edits it in place.
- Clicking a bar, point or slice highlights its category. In the Chart + data tab, hovering over a row highlights its point on the chart.
- Each widget has buttons to download a PNG or CSV, to duplicate it and to delete it. Delete or Backspace removes the selected widgets unless the layout is locked.

## Custom widgets

A custom widget is a React component that draws a widget when no built-in chart fits. You save it as `~/.nf-canvas/widgets/<name>.tsx`. It can draw inside the standard card or replace the whole card with its own styles. [WIDGETS.md](WIDGETS.md) explains how to write one and what data and helpers it receives.

The canvas reloads a custom widget in every open tab when its file changes. `nf-canvas check` type-checks your custom widgets. The `widgets/` folder has two examples: `kpi-tiles`, and `ledger`, which draws a print-style card without a frame.

## Use it with Claude Code

The `skills/nf-canvas` folder is a Claude Code skill. The skill teaches Claude to push the run that answers a question, to adjust the chart with `nf-canvas set`, and to write a custom widget when no built-in chart fits. To use it in every project, link it into your skills folder:

```bash
ln -s "$PWD/skills/nf-canvas" ~/.claude/skills/nf-canvas
```

To use it in one project only, link it into that project's `.claude/skills/` folder instead. The skill requires `nf-canvas` on your PATH, which `npm link` sets up. It works alongside the normalform skill that ships with `nf`.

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

Before you commit a change to the app, run `npm run typecheck`. `npm run build` checks that the app builds.

## API

The `nf-canvas` command and the browser app both use this HTTP API. The Vite dev and preview servers serve it. In each path, `:id` accepts a unique prefix of a widget id or `last`.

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

Every request with a body must send `content-type: application/json`. A page on another site cannot send that header without a CORS preflight request, and this server never answers one. Other sites therefore cannot write to the board.
