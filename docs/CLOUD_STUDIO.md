# Cloud Studio (online IDE)

Cloud Studio is the in-browser editor at `/ide`. It is built for competitive-programming practice: write a solution, paste a test input, read the output, and iterate.

Status: **the editor is implemented. Running code is not enabled by default.** The run endpoint exists and validates requests, but it answers `503 execution_not_configured` until a sandboxed runner is installed. Nothing in this feature executes user code inside the Next.js process, and no result is ever simulated.

## What is implemented

**Editing**
- Python 3.11, C++20 (GCC 13.2 template), and Java 21 languages. Switching language changes the file extension. An untouched starter is swapped for the new language's starter; code you wrote is kept.
- Syntax highlighting for all three languages (a tokenizer drives a coloured overlay behind a native textarea).
- Line numbers (hidden while word wrap is on), auto-indent on Enter, one extra level after a block opener, `{|}` expansion for C-like code, Tab / Shift+Tab over selections, Ctrl/Cmd+/ line-comment toggle, auto-closing `()`, `[]`, `{}`.
- Find and replace (Ctrl/Cmd+F, Ctrl/Cmd+H): case-sensitive, next match with wrap-around, replace one, replace all.
- Snippets for competitive templates (fast input reading, loops, buffered output) per language.
- Font size, indentation width, and word-wrap preferences.
- Edits are applied with `execCommand`, which keeps the browser's own undo history where the browser supports it. This is expected to make Ctrl+Z work after snippets, indentation, and replacements. It has not been verified in every browser; check it when you test.

**Workspace**
- Multiple files (up to 20), each with its own language. Open tabs; close a tab; reopen from the explorer. The last open tab cannot be closed.
- Create, rename, and delete files. Delete asks for confirmation. Reset a file to its starter (asks first).
- Download the open file; copy the code; copy the output.

**Input and output**
- Input tab for standard input (64 KiB limit, example insert).
- Output tab with run status, exit code, time, and memory when reported, plus stdout, stderr, and compiler output shown in separate blocks.
- Errors tab, Environment tab (facts only), and a resizable bottom panel (drag the handle, or focus it and use the arrow keys).

**Persistence**
- The whole workspace (files, open tabs, active file, stdin, preferences, panel height) autosaves to `localStorage` under `algoryva.cloud-studio.v1`, 400 ms after the last change, and on page hide.
- If the saved data is unreadable, it is copied to `algoryva.cloud-studio.v1.backup` before a fresh workspace starts, and the user is told.
- A full or blocked storage is reported in the status bar and as a notice, never silently ignored.

**Keyboard**
Ctrl/Cmd+Enter run · Ctrl/Cmd+S save now · Ctrl/Cmd+F find · Ctrl/Cmd+H replace · Ctrl/Cmd+/ comment · Ctrl/Cmd+B explorer · Tab / Shift+Tab indent.

## What is not implemented (and why)

| Requested in the spec | Status |
| --- | --- |
| Monaco editor | Not used. Monaco is a large dependency (several MB), and adding it is a separate decision. The textarea editor covers the editing, highlighting, and shortcuts above. |
| Full IntelliSense, language-server completion, bracket-pair colourisation, multi-cursor, code folding, minimap, whitespace rendering, quote auto-closing | Not implemented. The plain editor does not provide them, and this document does not claim them. |
| Real code execution (Python, C++, Java) | Not enabled. See "Execution" below. |
| Sample-test extraction, run against samples, custom test management, Codeforces import/submit, code sharing, solution history | Not implemented. These need the execution service and, for Codeforces, a separate integration decision. |
| Multi-folder projects | Not implemented. The model is flat, so folders can be added later without a migration. |

## Execution (the part that needs a decision)

The run path is in three pieces:

1. `POST /api/ide/run` (`src/app/api/ide/run/route.ts`). Requires a signed-in user (401 otherwise), rate limits per user (60 runs per hour, through the shared `AuthAttempt` limiter), validates the body with zod (`src/lib/ide/run-contract.ts`), then calls the configured runner. With no runner it returns `503 execution_not_configured`.
2. The runner seam (`src/lib/ide/runner.ts`). `getRunner()` returns `null` unless `IDE_RUNNER` names a registered adapter. The registry is empty today, so every value resolves to "disabled". An unknown or unimplemented name fails closed.
3. The sandbox itself. This lives **outside** the web process, on a separate Linux worker. The design, threat model, and open decisions (D1 to D4) are in `docs/CODE_JUDGE_ARCHITECTURE.md`. That document is still a proposal and needs maintainer approval before any worker is built.

To enable execution later, the worker must implement `Runner.run(request, signal)` and return a `RunOutcome` (see `run-contract.ts`). The web app must never run the code itself. Register the adapter in `RUNNERS` and set `IDE_RUNNER` to its name.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `IDE_RUNNER` | empty | Name of a registered runner. Empty disables execution (503). Documented in `.env.example`. |

No secret is needed to run the editor itself. Any future worker credential must be set in the worker's environment only, never in committed files or client code.

## Local development

```bash
npm install
npm run dev
# open http://localhost:3000/ide
```

The editor works without a database. Running code also needs a signed-in account, so sign in first (see the README for seeding and account setup).

## Tests

- `src/lib/ide/*.test.ts`: language catalogue, editing operations, tokenizer (round-trips the source exactly), workspace model and name rules, storage recovery and quota handling, run contract, browser client error mapping.
- `src/app/api/ide/run/route.test.ts`: authentication before body read, rate-limit key and order, content type, validation messages, the 503 path, runner pass-through, and no leakage of internal errors.
- `src/components/ide/CloudStudio.render.test.tsx`: the shell renders without browser state and never shows a fabricated result.

Run the same checks as CI: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

Not covered by automated tests, and to be checked by hand in a real browser: the exact caret and scroll alignment of the overlay at each font size, behaviour of `execCommand` undo in each browser, and the responsive layout on phones.

## Security notes

- Arbitrary user code must never run in the Next.js process, a server action, or a route handler. The route in this change does not run code.
- Inputs and sources are size-limited on the client and on the server, in bytes (`src/lib/ide/limits.ts`).
- The run endpoint requires a session and is rate limited. The 401 check happens before the body is read.
- Error responses never echo request content.
- Workspace data stays in the user's browser. Nothing is uploaded unless a run is requested.

## Limitations

- Output is shown as plain text only. Output that is very large is not truncated by the editor; the runner is responsible for capping it.
- Java runs as `Main.java` in the runner convention. The editor warns when a file is renamed for Java.
- Word wrap hides the line-number gutter, because wrapped lines no longer map to numbers.
- The 20-file limit and the storage notice are conservative defaults; they are not measured against a real quota.
