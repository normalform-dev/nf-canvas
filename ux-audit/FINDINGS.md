# nf canvas UX audit: findings

The audit ran on 2026-12-05 against an audit canvas at http://127.0.0.1:5201, which runs the same app code with a throwaway board of seven test widgets. The widgets cover a real nf run, a very long title and description with two warnings, 1,500 rows, one row, zero rows, the frameless Ledger and an 80-category bar chart. Playwright drove the installed Google Chrome at 375, 768 and 1440 pixels wide, in light and dark mode, and axe-core 4.14 checked accessibility. The checklist is Vercel's Web Interface Guidelines, from the `web-design-guidelines` skill.

Screenshots are in `ux-audit/before/`. Their names start with `empty-` (empty board), `full-` (the test board, then a selected widget) or `states-` (forced states). The machine-readable results are in `empty-report.json`, `full-report.json` and `states-report.json`.

What passed is listed at the end.

## P0: broken or blocking

| # | Finding | Screen and viewport | Screenshot | Why it matters | Suspected location |
|---|---|---|---|---|---|
| F1 | Selecting a widget on a narrow screen opens the 300-pixel inspector beside the canvas, which leaves the canvas 75 pixels wide. The toolbar and the mode bar then overlap the inspector, and nothing visible closes it; only Escape does. | Board with a selected widget, 375 | `before/full-375-dark-selected.png` | On a phone or a narrow window the canvas becomes unusable as soon as you select anything, and there is no visible way back. | `src/App.tsx:186`, `src/styles.css:135` |
| F2 | The empty-board card has a fixed width of 520 pixels, so at 375 it runs off the right edge and the page scrolls sideways. | Empty board, 375 | `before/empty-375-light-board.png` | The first screen a new user sees is cut off, including the command they need to copy. | `src/styles.css:65` |
| F3 | The toolbar and the mode bar overlap at 768 and below, and "nf canvas" wraps onto two lines at 375. | Every screen, 375 and 768 | `before/empty-375-light-board.png`, `before/full-768-light-board.png` | The lock and hand buttons sit under the toolbar's theme menu, so they are hard to hit. | `src/styles.css:46`, `src/styles.css:159` |
| F4 | When the server refuses a change, the inspector keeps showing the refused setting, for example "Bar" when the board still has "Line". The error banner cannot be dismissed and stays until some later save succeeds. | Inspector, save refused (409), 1440 dark | `before/states-save-refused-dark.png` | The screen disagrees with what is saved, and the banner doesn't say that nothing was saved. | `src/App.tsx:85`, `src/App.tsx:183` |

## P1: friction and accessibility

| # | Finding | Screen and viewport | Screenshot | Why it matters | Suspected location |
|---|---|---|---|---|---|
| F5 | Seven dropdown menus have no accessible name, which axe rates **critical** (`select-name`): the theme menu and every select in the inspector. Each inspector label is an `h4` that is not tied to its control. | Toolbar and inspector, all viewports | `before/full-1440-light-selected.png` | A screen reader announces "popup button" with no idea what it changes. | `src/App.tsx:174`, `src/components/Inspector.tsx:294` |
| F6 | The three tool buttons are announced as "Q", "H" and "V", because their only text is the shortcut key; the description is in `title`. | Mode bar, all viewports | `before/full-1440-light-board.png` | Screen-reader users cannot tell lock, hand and selection apart. | `src/components/Modes.tsx:51` |
| F7 | The selected chart-type chip is white text on `#257de0`, a contrast of 4.13:1, which fails WCAG AA (4.5:1). axe rates it **serious**. | Inspector, all viewports | `before/full-1440-light-selected.png` | The current chart type is the hardest text in the panel to read. | `src/styles.css:144` |
| F8 | A widget reached with Tab shows no focus ring, because React Flow removes the outline. Its accessible name is the whole text of the card. | Board, all viewports | `before/states-node-focus.png` | Keyboard users can't see which widget Enter or Delete will act on. | `src/styles.css:72`, `src/App.tsx:26` |
| F9 | The widget tabs (Chart, Data, Raw JSON, Source) and the chart-type chips don't expose which one is selected. | Widget card and inspector | `before/states-tab-data.png` | A screen reader cannot tell which view or chart type is active. | `src/components/WidgetNode.tsx:105`, `src/components/Inspector.tsx:96` |
| F10 | The data table's column headers sort on click, but they cannot be reached with the keyboard, and the sort order is not exposed. | Data tab, all viewports | `before/states-many-rows.png` | Sorting is mouse-only. | `src/components/DataTable.tsx:41` |
| F11 | Each widget's `<header>` and `<nav>` become page landmarks, producing six "banner" landmarks, and the page has no main landmark and no level-one heading (axe: `landmark-banner-is-top-level`, `landmark-unique`, `landmark-one-main`, `page-has-heading-one`, `region`). | Every screen | `before/full-1440-light-board.png` | Landmark navigation in a screen reader is noisy and has nowhere useful to jump. | `src/components/WidgetNode.tsx:75`, `src/components/WidgetNode.tsx:103`, `src/App.tsx:168` |
| F12 | The error for invalid props JSON is not connected to the field (no `aria-invalid` or `aria-describedby`). It repeats the parser's message without showing a valid example, and its red (`#dc3c3d`) is 4.41:1 on white, under 4.5:1. | Inspector, Ledger widget, 1280 light | `before/states-bad-json.png` | A user who types `{ region: West }` learns where the parser stopped, not how to write the props correctly. | `src/components/Inspector.tsx:289`, `src/styles.css:187` |
| F13 | When the board fails to load, the banner says only "The board did not load (500)". It drops the server's own message and gives no next step. The banner also has no `role="alert"`, and in dark mode it keeps its light-mode colors. | Load failure, 1440 light and dark | `before/states-load-error-dark.png` | The user cannot tell what went wrong or what to do. | `src/lib/api.ts:9`, `src/styles.css:62` |
| F14 | At 375, the zoom buttons (26×26), the tool buttons (36×32), the theme menu (26 high) and the widget buttons are under the 44-pixel touch-target minimum. | Every screen, 375 | `before/empty-375-light-board.png` | Hard to tap on a touch screen. | `src/styles.css:51`, `src/styles.css:164` |

## P2: polish

| # | Finding | Screen and viewport | Screenshot | Why it matters | Suspected location |
|---|---|---|---|---|---|
| F15 | While the board loads, the toolbar already says "0 widgets" over a blank canvas, and nothing says it is loading. | Slow load, 1440 | `before/states-slow-load-light.png` | On a slow load the board looks empty. | `src/App.tsx:172` |
| F16 | The table footer says "1 rows". | Data tab, one-row widget | `before/states-one-row.png` | A small grammar slip on every one-row table. | `src/components/DataTable.tsx:64` |
| F17 | The mini-map shows an empty frame on an empty board, and at 375 it covers a fifth of the screen. | Empty board, 375 and 1440 | `before/empty-1440-dark-board.png` | Visual noise with nothing to navigate. | `src/App.tsx:160` |
| F18 | The browser requests `/favicon.ico`, which does not exist, so every load logs a 404 error in the console. | Every load | (console log in `empty-report.json`) | A console error on every load hides real errors. | `index.html` |
| F19 | Dark mode does not set `color-scheme`, so the browser draws light scrollbars and form controls in places. | Dark mode, tables and the inspector | `before/full-1440-dark-selected.png` | Bright scrollbars in an otherwise dark interface. | `src/styles.css:19` |
| F20 | The inspector's text fields show focus only as a 1-pixel border color change. | Inspector, keyboard | `before/full-1440-light-selected.png` | Focus is easy to lose when tabbing through the inspector. | `src/styles.css:176` |
| F21 | "Fit all", a push arriving from the terminal and the zoom controls animate the view even when the system asks for reduced motion. | Board | — | Ignores `prefers-reduced-motion`. | `src/App.tsx:70`, `src/App.tsx:173` |
| F22 | Icon-only buttons (⧉, ✕, ‹, ›) are named only by `title`, and the pager arrows have no name at all. | Widget card, data table | `before/states-many-rows.png` | `title` is not reliably announced, and the pager arrows are unnamed. | `src/components/WidgetNode.tsx:98`, `src/components/DataTable.tsx:67` |
| F23 | The "Add a description" placeholder is muted text at 70% opacity, which fails 4.5:1. The final audit found it, at 375 with a widget selected that has no description. | Selected widget, 375 | `final/full-375-light-selected.png` (before the fix) | Low-contrast placeholder text. | `src/styles.css:87` |

## Not changed: needs a decision

These were recorded in `REPORT.md` with a recommendation for each. In the second round you asked for all five recommendations, and `REPORT.md` lists how each was carried out.

- **N1:** Deleting a widget, with ✕ or with the Delete key, is immediate and has no undo. Adding a confirmation or an undo changes the flow.
- **N2:** A result whose rows list is empty, such as `{"rows": []}`, appears as a one-row table holding `[]`. The fix belongs in table inference (`src/lib/datasets.ts:23`), which the server also relies on.
- **N3:** The console warns that the React Flow attribution is hidden (`proOptions.hideAttribution`), which React Flow allows only on a paid plan. This is a licensing question, not a design one.
- **N4:** After a refused save (F4), the canvas could fetch the widget again so that it shows what is actually saved. This changes how saves flow.
- **N5:** The default chart for 80 SKUs is a horizontal bar chart whose labels overlap. Changing chart inference is a behavior change.

## Passed

- Escape closes the inspector, and Enter on a focused widget selects it.
- Tab order follows the visual order: zoom controls, toolbar, mode bar, then widgets. No focus traps were found, and no focused element was off screen.
- No page errors and no failed API requests occurred in any normal flow.
- Long titles end with an ellipsis and show in full on hover, and long descriptions clamp at two lines.
- The 1,500-row table pages at 100 rows.
- The warnings pill and the Source tab show both warnings.
- Body text contrast passes in light and dark mode.
- Editing a title or description inline saves on Enter and cancels on Escape, and an empty title is refused, keeping the old one.
