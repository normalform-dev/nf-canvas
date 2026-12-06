# Custom widgets

A custom widget is a React component that draws a widget's data in place of the built-in chart. Use one when no built-in chart type fits: a KPI row, a heatmap, a funnel, a cohort grid, a map, a chart from another library, or controls that filter what the widget shows. The widget keeps its title, description, Data, Raw JSON and Source tabs, so the data behind a custom view stays one click away.

A custom widget is one file, `~/.nf-canvas/widgets/<name>.tsx`, which default-exports `defineWidget({...})`. The folder lives outside the app, so your widgets survive upgrades and work from every workspace. The canvas (`nf-canvas start`) finds the file, compiles it and reloads it in every open tab whenever it changes. You do not need to restart anything or reload the page.

## Make one

1. Write `~/.nf-canvas/widgets/<name>.tsx`. Use a lowercase name with dashes, such as `cohort-grid`; the `name` in the file must equal the file name. A file whose name starts with `_` is a shared helper and is not offered as a renderer.
2. Check it with `nf-canvas renderers`. The command compiles every file and prints each renderer's description, or the compiler's error with its line and column. `nf-canvas check` checks the types as well.
3. Draw a widget with it: `nf-canvas set <id> --renderer <name>`, or pass `--renderer <name>` to `push`. In the browser, the inspector's "Drawn by" menu does the same.
4. Give it props: `nf-canvas set <id> --prop metric=gross --prop top=5`, or replace them all with `--props '{"metric":"gross"}'`. The inspector shows the props as JSON and also shows any settings controls the widget defines.

`nf-canvas set <id> --renderer none` returns the widget to the built-in chart and keeps its props, so switching back later restores them.

The smallest widget looks like this:

```tsx
import { defineWidget, toNumber } from "nf-canvas/sdk";

export default defineWidget({
  name: "row-count",
  description: "The number of rows in the table, large.",
  component: ({ dataset, theme }) => (
    <div style={{ display: "grid", placeItems: "center", height: "100%", color: theme.text, fontSize: 48 }}>
      {dataset?.rows.length ?? 0}
    </div>
  ),
});
```

Two complete examples ship in the app's own `widgets/` folder, which `nf-canvas renderers` prints. A widget of yours with the same name replaces a built-in one. `kpi-tiles.tsx` has typed props, a sparkline you can click to highlight a category, and settings in the inspector. `ledger.tsx` is a frameless widget with its own card, styles from a CSS file, an editable title, animation and region filters saved as props.

## Draw the whole card

By default a custom widget sits inside the canvas's card, under its title bar and tabs. Set `frame: "none"` in the definition to draw the whole card yourself, with your own background, edges, title and type. The canvas then adds only a floating bar above the widget, which appears on hover or selection and holds a drag grip, a Data button that opens the standard card with its Data, Raw JSON and Source tabs, and the duplicate and delete buttons. In that standard card, the ◱ Card button returns to the widget's own card.

A frameless widget is also moved by any of its own elements that carry the class `widget-drag`, such as a masthead, so give it one. It draws its own title from `widget.title` and `widget.description`. To keep them editable, use the SDK's `EditableText` with `setTitle` and `setDescription`, as `ledger.tsx` does.

## Styling

A widget may import its own CSS file, such as `import "./_ledger.css"`, and the dev server reloads the styles without reloading the page. The page does not isolate that CSS, so scope every rule under one class that the widget puts on its outer element, such as `.ledger`. Otherwise a rule meant for the widget restyles the whole canvas. Inline styles and a `<style>` element work as well, and any font the system has can be used by name.

## What the component receives

The canvas calls `component` as a React component, so it can use hooks. Its props are:

| Prop | What it holds |
|---|---|
| `dataset` | The table chosen with `--path` (or in the inspector), otherwise the largest table that has a number column. It is `{ path, label, rows, columns }`, where each column is `{ name, kind, distinct }` and `kind` is `number`, `temporal` or `category`. It is `undefined` when the result holds no table. |
| `datasets` | Every table found in the result, including nested ones such as `quarters[].items`. |
| `result` | The script's whole result, untouched, for shapes the tables do not cover. |
| `props` | The widget's props: the definition's `defaults`, overlaid by what was saved. |
| `setProps(patch)` | Saves props on the board, merged into the current ones; `null` removes a key. Every open tab, and `nf-canvas show`, sees the change. |
| `highlight`, `setHighlight(values)`, `toggleHighlight(value)` | The categories highlighted on this widget, as strings. The inspector, `--highlight` and the Data tab share them. |
| `theme` | `dark`, `palette` (eight colors), and the inks `surface`, `text`, `muted`, `grid`, `axis` and `other`. Every color is a `#rrggbb` string, so a widget can mix or fade them. It follows the canvas's light or dark mode, and the object only changes when the mode does. |
| `size` | The width and height in pixels of the area the component fills. It changes as the widget is resized. |
| `widget` | `id`, `title`, `description`, `runId`, `script` and `warnings`. |
| `setTitle(text)`, `setDescription(text)` | Rename the widget or change its description, as double-clicking them does. An empty description removes it. |
| `selected`, `locked` | Whether the widget is selected, and whether the layout is locked. |

nf returns decimals as strings, such as `"1824050.66"`, so read every number with `toNumber(value)`. It returns `null` for a value that is not a number.

## What the SDK offers

Import these from `nf-canvas/sdk`:

| Export | Use |
|---|---|
| `defineWidget` | Declares the widget, with typed props when you pass a type: `defineWidget<MyProps>({...})`. |
| `EChart` | An ECharts chart that fills its parent and resizes with it. Pass any `option`; `onEvent={{ click: (p) => toggleHighlight(p.name) }}` receives ECharts events. What the event carries depends on the series: `p.name` is the category for bars, lines and pies, while a heatmap cell arrives as `p.value = [xIndex, yIndex, value]`. |
| `EditableText` | Text that becomes a field on double-click, saving on Enter or blur. A frameless widget uses it for its own title. |
| `Scroll` | A scrollable area. Scrolling inside it scrolls the content instead of panning the canvas. |
| `toNumber`, `numbers(rows, column)`, `distinct(rows, column)` | Read numbers and category values from rows. |
| `compact`, `full` | Format a number as `1.2M` or `1,234,567`. |
| `escapeHtml` | Escape text you put into an ECharts tooltip's HTML. |
| `useElementSize` | The pixel size of an element of your own. |

A widget can import any package installed in the app, and you can install more by running `npm install <package>` in the app's folder, such as `d3` or `@visx/heatmap`; widgets in your home folder find them there. A widget can also import a helper file of its own, such as `./_scales.ts`, from the same folder.

## Settings in the inspector

`settings` is an optional second component, which the inspector shows when the widget is selected. It receives the same props, so it saves with `setProps`. To match the inspector, wrap each control in `<div className="field">` with an `<h4>` label, and put checkboxes inside `<div className="checks">`:

```tsx
settings: ({ dataset, props, setProps }) => (
  <div className="field">
    <h4>Measure</h4>
    <select value={props.metric} onChange={(e) => setProps({ metric: e.target.value })}>
      {dataset?.columns.filter((c) => c.kind === "number").map((c) => <option key={c.name}>{c.name}</option>)}
    </select>
  </div>
),
```

## Rules that keep a widget working on the canvas

- **Fill the area and follow `size`.** The component sits in a box of `size.width` by `size.height`, so lay out for that box, and use `height: "100%"` on the outer element. Do not use `position: fixed` or draw outside the box.
- **Read colors from `theme`.** Give series colors from `theme.palette` in order, the first series first, and keep a series' color when filters hide others. Past eight series, fold the rest into an "Other" bucket colored `theme.other`. Text uses `theme.text` and `theme.muted`, never a series color.
- **Keep the canvas's gestures working.** Clicks, drags and keys inside a custom widget reach the widget and do not move it. Wrap anything that scrolls in `<Scroll>` (or give it the `nowheel` class), because otherwise scrolling pans the canvas. Stop the key events of your own inputs with `e.stopPropagation()`, so that Delete or V typed in a field does not delete the widget or switch tools.
- **Highlight values from any column.** For a custom widget, the canvas accepts any value that appears in the widget's table, so a widget can highlight SKUs, regions or quarters. Values are compared as strings.
- **Save state you want to keep with `setProps`.** React state disappears when the page reloads or the file changes, while props stay on the board and reach the command line. Keep hover and other passing state in React.
- **Handle a missing or odd table.** `dataset` can be `undefined`, a column can be missing after `--path` changes, and a value can be `null`. Show a short message instead of throwing.
- **Write the description for the next reader.** `nf-canvas renderers` prints it, and Claude chooses a renderer from it, so say what the widget shows and what columns it expects.

The component can use hooks, such as `useState` for hover state, because the canvas calls it as a React component.

When a widget throws, the canvas shows the error on that widget only and draws it again after the next save of the file. A file that does not compile shows the compiler's message in the same place.

## Limits

- Custom widgets load in the dev server, which `nf-canvas start` and `npm run dev` both run. `npm start` builds the app once, so a widget written while it runs appears only after the next `npm start`.
- PNG export covers built-in charts only. CSV export works on every widget, because it exports the table.
- A widget's code runs in the page with the same access as the canvas, so write it as you would any code in this repository.
