# nf canvas UX hardening: report

**Branch:** `ux-hardening/2026-12-05`, 38 commits on top of `main` (`74d55ba`), over two rounds. It is not merged and not pushed.
**Audited:** an audit canvas on port 5201 with a throwaway board, running this branch's code. Your live board (5199) and scratch board (5200) were not touched by the audit.
**Tools:** Playwright 1.65 driving the installed Google Chrome (headless), axe-core 4.14, and Claude in Chrome for a final check in a real window. The checklist is Vercel's Web Interface Guidelines (the `web-design-guidelines` skill). The `frontend-design` skill was not installed, at your request.

The findings, with their evidence, are in [FINDINGS.md](FINDINGS.md). Screenshots are in `before/`, `after/` (one set per batch of fixes, named `b<batch>-…`) and `final/`.

## Summary

- **The canvas now works on a phone.** On a 375-pixel screen, selecting a widget used to squeeze the canvas to 75 pixels behind the inspector. The inspector is now a sheet over the lower part of the screen, with a Close button at every width. The empty-board card, toolbar and tool bar no longer run off the screen or overlap each other.
- **axe reports no violations.** The baseline had two to eight rule failures on every screen, including seven unlabeled dropdowns (critical) and a failing contrast on the selected chart chip (serious). The final audit has zero, at 375, 768 and 1440 pixels, in light and dark mode, on the empty board, the full board and with the inspector open.
- **Keyboard users can see and reach everything.** Widgets show a focus ring and have short names. Table columns sort from the keyboard and announce their order. The selected view and chart type are announced, and the tool buttons are named by what they do instead of "Q", "H" and "V".
- **Errors explain themselves.** A refused save now says "Not saved", explains that the board kept its earlier setting, can be dismissed and follows dark mode. A failed load keeps the server's reason and says what to do next. Invalid props JSON shows a valid example and is tied to its field.
- **Small details are handled.** The toolbar says "Loading…" while the board loads, and tables say "1 row". The favicon 404 is gone, dark mode sets `color-scheme`, view animations respect reduced motion, and fixed controls are at least 44 pixels on touch screens.

## Before and after

Each fix is its own commit. "Before" and "after" are paths under `ux-audit/`.

| Finding | Fix | Commit | Before | After |
|---|---|---|---|---|
| F1 Inspector squeezes the canvas to 75px at 375, and has no visible close | Bottom sheet below 700px; a heading and a Close button at every width; toolbar layout follows the canvas width | `50d0913` | `before/full-375-dark-selected.png` | `after/b2-selected-375-dark.png`, `after/b11-selected-768-light.png` |
| F2 Empty card runs off a phone screen | Width capped to the screen | `056633d` | `before/empty-375-light-board.png` | `after/b1-empty-375-light.png` |
| F3 Toolbar and tool bar overlap at 768 and below | The tool bar moves to the top right, then to the bottom centre; the toolbar wraps | `056633d` | `before/full-768-light-board.png` | `after/b1-board-768-light.png` |
| F4 Refused save: no "not saved" message, can't dismiss, light colours in dark mode | "Not saved:" plus what happened and how to see it; alert role; dismiss button; danger tokens | `2e05205` | `before/states-save-refused-dark.png` | `after/b3-save-refused-dark.png` |
| F5 Seven unlabeled dropdowns (axe critical) | A shared `Select` named by its field's heading; labels on the theme and region menus | `3c4d620` | `before/full-1440-light-selected.png` | `after/b5-selected-1440-light.png` |
| F6 Tool buttons named "Q", "H", "V" | aria-labels, aria-keyshortcuts, key caps hidden | `d6d8541` | `before/full-1440-light-board.png` | `final/full-1440-light-board.png` |
| F7 Selected chip contrast 4.13:1 | New `--accent-strong` token, the same blue one step darker (5.64:1) | `b3421d8` | `before/full-1440-light-selected.png` | `after/b7-selected-1440-light.png` |
| F8 No focus ring on widgets | Accent ring on keyboard focus; widget named by its title | `eee318b` | `before/states-node-focus.png` | `after/b8-node-focus-light.png` |
| F9 Selected view and chart type not announced | aria-pressed; "Bar →" named "Horizontal bar" | `903edb7` | `before/states-tab-data.png` | `final/states-tab-data.png` |
| F10 Table sorts with the mouse only | Header buttons with aria-sort and a focus ring; Raw JSON can take focus | `fac0c34` | `before/states-many-rows.png` | `after/b10-sorted-by-keyboard.png` |
| F11 Six banner landmarks, no main landmark, no h1 | Plain widget heads, a named view group, `<main>`, the toolbar title as the h1 | `ae55ba7` | `before/full-1440-light-board.png` | `after/b11-board-1440-light.png` |
| F12 Props JSON error not tied to the field, no example | aria-invalid, aria-describedby, alert role; a valid example; danger colours | `0d10b5f` | `before/states-bad-json.png` | `after/b12-bad-json-light.png` |
| F13 Load error drops the server's reason | Keeps the reason, and says to check the log or restart, then reload | `67d10d1` | `before/states-load-error-dark.png` | `after/b4-load-error-dark.png` |
| F14 Touch targets under 44px at 375 | 44px for fixed controls on coarse pointers | `521d789` | `before/empty-375-light-board.png` | `after/b14-touch-inspector-375.png` |
| F15 "0 widgets" while loading | "Loading…", or "Not loaded" after a failure | `67bbf21` | `before/states-slow-load-light.png` | `after/b15-slow-load.png` |
| F16 "1 rows" | "1 row", and counts formatted with the reader's locale | `b397c17` | `before/states-one-row.png` | `final/states-one-row.png` |
| F17 Empty mini-map | Hidden until the first widget arrives | `31519f0` | `before/empty-1440-dark-board.png` | `final/empty-empty-1440-dark.png` |
| F18 Favicon 404 on every load | An empty data: icon | `edfffa4` | `before/empty-report.json` (console) | `final/full-report.json` (no console errors) |
| F19 No `color-scheme` in dark mode | Set for both modes | `97ffd7e` | `before/full-1440-dark-selected.png` | `final/full-1440-dark-selected.png` |
| F20 Inspector focus is a 1px colour change | 3px accent ring on keyboard focus | `3a93ec8` | `before/full-1440-light-selected.png` | `final/full-1440-light-selected.png` |
| F21 View animations ignore reduced motion | No animation when reduced motion is on | `dd7e670` | — | — |
| F22 Icon buttons named only by title, pager arrows unnamed | aria-labels | `22e19ca` | `before/states-many-rows.png` | `final/states-many-rows.png` |
| F23 Placeholder text under 4.5:1 (found in the final audit) | Muted ink at full opacity | `1d24ab6` | the first final run's axe result | the final axe re-run (0 violations) |
| (extra) An empty inline field's name didn't match its placeholder | The name uses the placeholder's text | `c3d75b5` | — | — |

## Still open

- **Buttons inside widgets** (PNG, CSV, duplicate, delete, the view buttons) stay under 44 pixels on touch screens. They live on the canvas and scale with its zoom, so no fixed size can guarantee 44 pixels. Making them reliably large would mean a different touch layout for widgets, which is a design decision.
- **The data table still renders 100 rows per page** without virtualization. That is within the guidelines' tolerance for a paged table, and scrolling stayed smooth with 1,500 rows.
- **One check in my script has a false negative.** The tab-walk check reports "focus not visible" on widgets, because it inspects the node itself while the ring is drawn on the card inside it. Screenshots `after/b8-node-focus-*.png` show the ring.

## Decisions, now resolved

You asked for every recommendation below to be carried out, and each is now done on this branch.

| # | What was open | What the canvas does now | Commit |
|---|---|---|---|
| N1 | Deleting a widget was immediate and had no undo. | Deleting hides the widget and shows "Widget deleted · Undo" for six seconds. Undo, or ⌘Z or Ctrl+Z, brings it back. The canvas sends the delete when the message ends, at the next delete, or as the tab closes. | `39d2454` |
| N2 | A result with an empty list showed a one-row table holding `[]`. | A result that holds only an empty list is a table with no rows, and the chart and Data tab say "This result has no rows". Beside real tables an empty list is ignored, and beside scalar fields those fields still show as one row. | `5f9b997`, a later follow-up commit |
| N3 | The React Flow attribution was hidden, which needs a paid Pro plan. | The attribution shows in the bottom-right corner, and the mini-map sits above it. | `39d2454` |
| N4 | After a refused save, the panel kept showing the refused setting. | The canvas reloads that widget from the board, so the panel shows the saved setting, and the message says so. | `39d2454` |
| N5 | An 80-category bar chart drew overlapping labels. | A bar chart with more than 30 categories draws the largest 20 and says so under the plot. The Data tab still has every row, highlights may still name any category, and a date axis is never cut. Folding the rest into one "Other" bar was tried and dropped, because its sum dwarfed every real bar. | `5493bb3` |

## Test, typecheck and axe results

The repo has no test suite, so the baseline is a typecheck plus a production build.

| Check | Baseline (`main`) | Final (this branch) |
|---|---|---|
| `tsc --noEmit` | Pass | Pass |
| `vite build` | Pass | Pass |
| axe, empty board (6 views) | 2 rules per view: `select-name` (critical), `region` | 0 |
| axe, full board (6 views) | 5 rules per view: `select-name` (critical) and 4 landmark rules | 0 |
| axe, inspector open (6 views) | 8 rules per view: `select-name` ×7 (critical), `color-contrast` (serious) and 6 landmark/heading rules | 0 |
| Console errors on load | A favicon 404 on every load | None |
| Failed requests in normal flows | None | None |
| Layout: page overflow or chrome off screen | Empty card off screen at 375; toolbar and tool bar overlapping at 375 and 768; canvas 75px wide with the inspector open at 375 | None. At 375 the inspector sheet covers the canvas on purpose |

The six views are 375, 768 and 1440 pixels, each in light and dark mode. The raw results are in `before/*-report.json` and `final/*-report.json`.

## Second round: your follow-up requests

These changes came from your messages during the second round. Screenshots and the performance measurements are in `round2/`.

| Request | What changed | Commit | Screenshot |
|---|---|---|---|
| Use in-app drop-downs, not the system menu | Every drop-down is the canvas's own menu (`src/components/Select.tsx`), drawn in its colours in light and dark, with the full keyboard behaviour of a native menu. The SDK exports it, so custom widgets use it the same way as a `<select>`. Your four store widgets in `~/.nf-canvas/widgets` now use it, with labels, which means they need this branch: on `main` they fail to load. Their earlier copies are in `~/.nf-canvas/widgets.backup-2026-12-05`. | `fc5c2b1` | `round2/menu-open-dark.png`, `round2/menu-theme-light.png` |
| Make widget settings resizable, and fix the close mark | Drag the panel's left edge, or focus it and use the arrow keys, Home and End; a double-click resets it. The browser remembers the width, between 260 and 640 pixels. The close mark is drawn, so it sits centred. | `0eec793` | `round2/resized-light.png`, `round2/inspector-head-dark.png` |
| No white edge when dragging the canvas | The app is fixed to the window, the page cannot bounce, and the page behind the app has the canvas colour in both themes. Headless Chrome cannot reproduce a trackpad bounce, so this is a likely fix that needs your confirmation on a trackpad. | `fc5c2b1` | — |
| A setting to centre a selected widget | "Focus on select" in the toolbar. When it is on, selecting one widget, by a click or with Enter, flies the view to centre it beside the panel and pulses its outline once. Dragging a widget does not move the view, and reduced motion skips the animation. | `fc5c2b1` | `round2/focus-dark.png` |
| Crowded bar labels | Side-by-side bars keep a gap, groups keep a wider one, and value labels that would still collide are hidden (the tooltip has them). Together with N5 this fixes the chart in your screenshot. | `fe660d5`, `5493bb3` | `round2/spacing-dark.png` |
| Performance | ECharts loads as its own file, in parallel, and charts start a few per frame instead of all at once. | `8767206` | — |

**Performance on a 40-widget board** (Chrome, median of three runs, `round2/perf-*.json`):

| Measure | Before | After |
|---|---|---|
| Time until every chart has drawn | 992 ms | 790 ms |
| Main-thread long tasks during load | 486 ms (largest 424 ms) | 62 ms |
| Frame time while panning and zooming (median and 95th percentile) | 16.7 and 16.8 ms | 16.7 and 16.8 ms |
| JavaScript heap | 74 MB | 65 MB |
| Script needed before the canvas draws (gzipped) | 542 kB | 174 kB, with ECharts (373 kB) downloading alongside |

**Checks after the second round:** typecheck and build pass. axe reports no violations on the test board, empty, full and with a widget selected, at 375, 768 and 1440 pixels in light and dark, and none with a menu open. A sweep of every window width from 360 to 1920 pixels, with the panel closed and open at 260, 320 and 640 pixels, found no overlapping controls.

**Still open, in your own widgets:** on your live board, axe flags two things that come from custom widgets in `~/.nf-canvas/widgets`, not from the canvas. The KPI tiles' green "▲ 5.4% vs 2025-Q2" text fails contrast in light mode, and the rank chart's lines have spoken names ("SKU-0076, latest rank 1. Press Enter to highlight.") that do not start with their visible text. I left both alone, since they are your widget designs.
