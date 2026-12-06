# UX hardening pass: stopped at setup

**Status:** stopped at Phase 0, step 4. The Playwright MCP server is not connected to this Claude Code session, and the brief says not to audit from code alone, so no audit, fixes or screenshots were made.

**Date:** 2026-12-05
**Branch:** `ux-hardening/2026-12-05`, created from `main` at `74d55ba`. It has no commits yet; nothing is committed.
**App:** nf canvas at http://127.0.0.1:5199, started with `nf-canvas start`. The brief's `<URL>` and `<command>` placeholders were not filled in, so this was inferred from the session.

## Setup checklist

| Step | Result |
|---|---|
| 1. Create the branch | Done: `ux-hardening/2026-12-05` |
| 2. Install the design skills | Installed `web-design-guidelines` from vercel-labs/agent-skills into `.claude/skills/` (recorded in `skills-lock.json`). `frontend-design` was not installed, at the owner's request |
| 3. Confirm the skill | `web-design-guidelines` is a rules checklist only: no scripts and no network calls. Its rules file matches the SHA-256 the skill publishes |
| 4. Confirm the Playwright MCP is connected | **Failed.** No `playwright` MCP tools are available in the session |
| 5. Start the app and record the test baseline | Not run. The app is already running on port 5199. The repo has no test suite; `npm run typecheck` is the only automated check |

## To resume

1. Add the Playwright MCP server, for example `claude mcp add playwright -- npx @playwright/mcp@latest`, then restart Claude Code so its tools load.
2. Run the brief again with the URL and start command filled in: `http://127.0.0.1:5199` and `nf-canvas start`.

Claude in Chrome is connected and could drive the browser instead, but the brief names Playwright, so the pass did not substitute it without asking.
