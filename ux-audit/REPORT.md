# nf canvas UX hardening: report

**Branch:** `ux-hardening/2026-12-05`, 25 commits on top of `main` (`74d55ba`). It is not merged and not pushed.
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
- **Your own copy of the Ledger** in `~/.nf-canvas/widgets/ledger.tsx` still has an unlabeled region menu. I fixed the built-in copy in the repo, but your copy replaces it and lives outside the repo, so I left it alone. To fix it, copy the one-line change from `widgets/ledger.tsx` (`aria-label="Region"`), or copy the file over again.
- **The data table still renders 100 rows per page** without virtualization. That is within the guidelines' tolerance for a paged table, and scrolling stayed smooth with 1,500 rows.
- **One check in my script has a false negative.** The tab-walk check reports "focus not visible" on widgets, because it inspects the node itself while the ring is drawn on the card inside it. Screenshots `after/b8-node-focus-*.png` show the ring.

## Needs a decision

| # | What I left alone | Why | My recommendation |
|---|---|---|---|
| N1 | Deleting a widget, with ✕ or with the Delete key, is immediate and has no undo. During the final Chrome check, my own keyboard walk pressed Enter on a focused ✕ button and deleted a test widget from the audit board. That is exactly the accident this allows. | Adding a confirmation or an undo changes the flow, and an undo also needs the server to restore a widget. | Add a five-second "Widget deleted · Undo" toast. Keep the deletion local until the toast expires, then send the DELETE. Avoid a confirmation dialog, which slows down every deliberate delete. |
| N2 | A result whose rows list is empty, such as `{"rows": []}`, shows as a one-row table holding `[]`, instead of "This result has no rows". | The cause is in table inference (`src/lib/datasets.ts:23`, `isRowList` requires at least one row), which the server's checks also use. | Treat an empty array under a key as an empty table with no columns, and show "This result has no rows" in the chart and data views. |
| N3 | The console warns that the React Flow attribution is hidden (`proOptions.hideAttribution`). | React Flow allows hiding it only on a paid Pro plan, so this is a licensing question. | Either show the attribution (it is small, in a corner) or confirm a Pro subscription, then leave the setting. |
| N4 | After a refused save, the inspector still shows the refused setting until you reload. The banner now says so. | Reverting means fetching the widget again after a failed save, which changes how saves flow. | On a failed save, fetch the widget with `GET /api/widgets/:id` and replace the local copy, so the screen always matches the board. |
| N5 | The default chart for 80 SKUs is a horizontal bar chart whose labels overlap. | Changing chart inference changes what a push draws. | Above about 30 categories, default to the top 20 plus "Other", or to a table. |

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
