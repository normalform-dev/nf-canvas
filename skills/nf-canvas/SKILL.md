---
name: nf-canvas
description: Push nf results to nf canvas, a local infinite canvas of interactive chart widgets, set up or change those widgets from the command line, and write custom React widgets for views the built-in charts cannot draw. Use after an nf run that answers the user's question when nf canvas is installed, and whenever the user asks to chart, visualize, show, highlight, recolor, rearrange, resize, rename, describe, duplicate or delete something on the canvas, or asks for a custom or new kind of visualization.
---

# nf canvas

nf canvas is a local web app at http://127.0.0.1:5199 that turns an nf envelope into a widget: an interactive chart, the rows behind it, the raw result and the run it came from. The user arranges widgets on an infinite canvas in the browser. Everything they can do there, the `nf-canvas` command can do too, and each change shows up at once in every open tab.

The command is `nf-canvas`, which `npm link` in the nf-canvas folder puts on PATH. When it is not on PATH, call `bin/nf-canvas.mjs` in the nf-canvas folder by its full path. `nf-canvas --help` prints every option, and `nf-canvas start` starts the canvas when it is not running.

## Push every answer

Run the question as the normalform skill says and read its envelope first: `ok`, `result`, `warnings` and `evidence`. Once the run that answers the question has succeeded, push that run by its id, with a title and the question in the user's words:

```bash
nf runs show run_f692bd5ceb8a | nf-canvas push \
  --title "Spend by quarter" --question "How did spend move quarter over quarter?"
```

- Push from `nf runs show <run id>`, not by piping `nf run` straight into `push`, because the direct pipe hides the envelope that you must check before you report.
- Push only the run that answers the question, not exploring runs or runs that failed. `push` refuses an envelope whose `ok` is false.
- `push` prints the new widget's short id. Use that id for the `set` calls that follow, rather than `last`, because the user may push or edit widgets at the same time.
- When `push` exits 3, the canvas is not running. Start it with `nf-canvas start`, which runs it in the background, and push again.
- The widget keeps the run's warnings and evidence, so report the answer to the user as the normalform skill says; the push adds to that report, it does not replace it.

## Pick a good chart, then fix it with set

A push infers the table, the chart and its fields from the result, and the inference is often not what the question needs. After a push, read what the widget draws and change it:

```bash
nf-canvas show 5060a1b2      # settings, the effective chart, and every table with its columns
nf-canvas set 5060a1b2 --path "quarters[].items" --x sku --y units --chart bar-horizontal --sort value-desc
```

`show` prints JSON with `config` (what is stored), `effective` (what the canvas draws, including `categories` and `seriesColors`) and `tables` (each table's `path` and its columns as `name:kind`, where kind is number, temporal or category). Use those names: the server refuses a table, column or highlight that does not exist, and its message lists the valid ones.

Chart options can also go on `push` directly when you already know the shape of the result.

## Commands

| Command | What it does |
|---|---|
| `push [options]` | Reads an nf envelope on stdin and adds it as a widget; `--raw` pushes a bare JSON result |
| `update <id> [--reset]` | Reads an nf envelope on stdin and replaces that widget's data, keeping its title, description, layout and settings. Use it to refresh a widget from a new run of the same script. Highlights the new data lacks are dropped; when the new result no longer fits the settings the canvas refuses it, and `--reset` infers the chart settings again |
| `list [--json]` | Lists widgets: short id, title, chart, table, position, size and run |
| `show <id>` | Prints one widget's settings, what it draws, and the tables and columns it can use |
| `set <id> [options]` | Changes any setting below |
| `duplicate <id>` | Copies a widget with its settings, to show the same data a second way |
| `delete <id>` | Removes a widget. Ask the user first unless they asked for the deletion |
| `start`, `stop` | Starts the canvas in the background, or stops it. `start` prints where the board and widgets live |
| `renderers [--json]` | Lists the custom widgets, built in and the user's, with their descriptions, or the compiler's error for a file that does not load |
| `check` | Type-checks the custom widgets in `~/.nf-canvas/widgets` |

`<id>` is a widget id, a unique prefix of one as `list` prints it, or `last` for the newest widget.

## Settings for push and set

| Option | Effect |
|---|---|
| `--path <path>` | Which table in the result to draw, such as `overall`, `byRegion` or `quarters[].items`. Changing it resets x, y, series, colors and highlight |
| `--chart <type>` | `bar`, `bar-horizontal`, `bar-stacked`, `line`, `area`, `area-stacked`, `scatter`, `pie` (a donut) or `table` |
| `--x <column>` | The category axis, or the slices of a pie |
| `--y <a,b>` | The measures. Several measures share one value axis, so pick measures on the same scale |
| `--series <column\|none>` | Splits one measure into a series per value of a column, such as `group` for byRegion. Past eight values, the smallest fold into Other |
| `--aggregate <how>` | How rows that share a category combine: `sum` (default), `avg`, `min`, `max`, `count` or `first` |
| `--sort <order>` | `none` (as returned), `x-asc`, `x-desc`, `value-desc` or `value-asc` |
| `--color <series=#hex>` | Sets one series' color (repeatable). For a single measure the series is the measure's name, and for a pie each slice is a series. `--reset-colors` returns all to the palette |
| `--highlight <a,b>` | Highlights exactly these categories and dims the rest. `--add-highlight` and `--remove-highlight` (repeatable) edit the list; `--clear-highlight` empties it |
| `--labels`, `--no-labels` | Value labels on the marks |
| `--legend`, `--no-legend` | The legend, shown by default when there are two or more series |
| `--smooth`, `--no-smooth` | Smooth lines, for line and area charts |
| `--zero`, `--no-zero` | Whether a line or area chart's value axis starts at zero |
| `--reset` | Forgets every chart setting so the canvas infers them again (`set` only) |
| `--title <text>` | Renames the widget (`set`; on `push` it is the initial title) |
| `--description <text>` | The line under the title, such as the question the widget answers. `--question` is the same option, and `--description ""` removes it |
| `--renderer <name\|none>` | Draws the widget with the custom widget `<name>`; `none` returns to the built-in chart |
| `--props <json>`, `--prop <key=value>` | Replaces the custom widget's props, or sets one (repeatable; the value is read as JSON when it parses, and `key=null` removes it) |
| `--position <x,y>` | Moves the widget on the canvas (`set` only). A new widget lands in free space on its own |
| `--size <w,h>` | Resizes the widget, at least `320,240` (`set` only) |

## Build a custom widget when no chart fits

The built-in charts cover bars, lines, areas, scatter, donuts and tables. When the answer needs another view, such as KPI tiles, a heatmap, a funnel, a cohort grid or a chart with its own controls, write a custom widget: a React component in `~/.nf-canvas/widgets/<name>.tsx`, which every workspace shares. Read `WIDGETS.md` in the nf-canvas folder first (`nf-canvas renderers` prints the folder), because it gives the contract, the SDK (imported as `nf-canvas/sdk`) and the rules a widget follows on the canvas. The built-in `kpi-tiles` and `ledger` widgets in the app's `widgets/` folder are full examples.

1. Run `nf-canvas renderers` to see whether an existing widget already does the job, and reuse it with different props if one does.
2. Write the file, then run `nf-canvas renderers` again until it prints your description instead of an error. Also run `nf-canvas check`.
3. Assign it with `nf-canvas set <id> --renderer <name> --prop ...`. Open tabs pick up the file and every later edit on their own.
4. For a view that should not look like the canvas's card, set `frame: "none"` and draw the whole card, with styles scoped under one class in a CSS file of its own. The built-in `ledger` widget shows how.
5. Make it general. Read column names from `props` with sensible defaults instead of hard-coding one result's columns, so the next push can reuse the widget, and describe in `description` which columns it expects.

## The user's tools in the browser

The canvas has two interaction modes, as in Excalidraw: the selection tool (V or 1) selects, moves and resizes widgets and selects several by dragging a box on the background, and the hand (H or 2, or hold Space) pans by dragging anywhere. In both, scrolling pans and pinching zooms. The user edits a widget's title or description by double-clicking it. The lock (Q) locks the layout, so widgets cannot be moved, resized or deleted in the browser. These are the user's view settings, kept in their browser; the command line is not affected by them and does not change them.

## Good habits

- Name each widget after what it shows, not after the script.
- Use a line for change over time, bars for comparing categories, a horizontal bar for long category names such as SKUs, and a donut only for parts of one whole with eight or fewer parts.
- Never put two measures of different scale on one chart. Duplicate the widget and give each copy one measure.
- Highlight what the answer is about, such as the quarter that dipped, so the user sees it without reading the table.
- To lay several widgets out side by side, leave a 40-pixel gap: a widget is 640×440 by default, so the next one in a row goes at x + 680.
