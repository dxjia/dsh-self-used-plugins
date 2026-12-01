# dsh-genui-metered

On-demand A2UI generative UI for DeepSeek Harness: the model answers in prose as usual and, only when a visual or interactive view materially helps, calls `genui_render` to place an interactive card inline in the conversation. Most answers stay plain text. Includes first-class DFX accounting of the extra tokens and AI round trips that genui introduces.

Design rationale: [DESIGN.md](./DESIGN.md). DSH compatibility: `>=0.2.2-rc.5 <0.3.0`.

## How it works

- **Host**: registers the `genui_render` tool (A2UI Express DSL argument), compiles and validates it server-side with `@a2ui/agent` against the built-in basic v1 catalog, and persists the wire messages as replayable card metadata. Explanatory diagrams are supported through `Image` with inline SVG data URLs (browser-sandboxed, no script execution); the skill teaches the pattern with a triangle-proof few-shot. A short resident guidance section plus an on-demand `a2ui-genui` skill (~6k tokens, loaded only before first use) keep the resident cost small.
- **Charts**: a `Chart` component taking a library-neutral map (`kind` + `data` + field references). Adapters translate it to a renderer; ECharts is the only one shipped, so the model never sees a library name and swapping renderers touches nothing model-facing. Records persisted before the swap are converted on the fly, so old cards keep working.
- **Sequences**: `Timeline` (ordered events with a time label) and `Steps` (stages of one process) read neutral maps with a four-value status (`ok`/`warn`/`error`/`pending`) and an optional `direction`. `Steps` defaults to `auto`: horizontal when the card is wide enough and the track has at most six stages, vertical otherwise, so a narrow column never squeezes labels. `current` alone places every stage; an authored status overrides it.
- **Client**: each settled call projects a top-level `conversation.chat.node` card (always visible, independent of the collapsed process group) rendering an `@a2ui/react` surface via a lazy chunk; the tool row inside the process group stays a compact reference. Button/form actions route through a Typert Remote back into the session as a bounded `[genui-action]` user message (configurable: new turn, steering, or silent).
- **Streaming**: while the model writes the `express` argument, a `genui-live` conversation node folds the `tool-call-delta` stream and compiles each completed statement client-side with `@a2ui/agent`'s incremental Express stream, so the card builds up inside the process group before the tool executes. The live preview is process-local and never replayed; the settled card replaces it when the tool returns.
- **DFX**: a `session/event` recorder attributes renders, skill loads, failures, retries, and action round trips per turn/step, splits measured adapter usage from heuristic estimates, persists JSONL under `~/.dsh/genui-dfx/`, and shows a per-session panel in Settings → GenUI usage with JSON export.

## Install

From this repository root (build once, then add):

```sh
cd dsh-genui-metered
pnpm install
pnpm build
dsh plugin --profile web add ./dsh-genui-metered
```

Restart DSH. Prebuilt tarball (offline, zero dependency resolution at install time):

```sh
dsh plugin --profile web add ./dsh-genui-metered-0.3.0.tgz
```

The built package is self-contained: all A2UI runtime code is inlined into `lib/`; the only runtime dependencies are `zod`/`zod4` (Typert protocol requirement, same precedent as dsh-git-branch) and services the profile already provides. No A2UI repository, Python, MCP server, or runtime network access is needed.

## Config

Set on the plugin row in cordis.yml / profile patch:

| Field | Default | Meaning |
|---|---|---|
| `enabled` | `true` | Register tool, skill, guidance, service |
| `promptPolicy` | `section+skill` | `tool-only` drops the resident guidance section |
| `interaction` | `followup` | UI action routing: `followup` (new turn), `steer`, `silent` |
| `maxDslChars` | `8000` | Express argument character cap |
| `maxComponents` | `64` | Components per surface cap |
| `maxConsecutiveFailures` | `2` | Failures before the tool advises a text fallback |
| `dfxEnabled` | `true` | Record token/round-trip DFX |

## Model Experience

- Resident per step: tool schema + guidance section + skill catalog entry, budget-gated to ≤500 estimated tokens (tests enforce).
- First UI use in a session: +2 model steps (skill load, render) and a one-time ~6k-token skill body; later uses: +1 step. Pure-text answers: +0 steps.
- Tool results never echo the compiled JSON back to the model; the full wire messages live only in GUI card metadata.
- Express DSL output is ~297 tokens median per view (official A2UI benchmark), versus ~807 for raw JSON.

## DFX

- Settings → **GenUI usage**: the session picker shows each session's title (durable title → project basename → id fallback, via the framework `useSessions` seat), with the raw id listed below for traceability. Per-session counters (renders, extra steps, action round trips, validation failures) and dual-track tokens — *measured* from adapter usage, *estimated* from the harness token-meter heuristic; never merged into one unlabeled number. Export JSON per session.
- Offline billing-grade replay: `node scripts/dfx-replay.mjs <sessionId>` folds `~/.dsh/sessions` JSONL and reports measured usage next to the online record count.
- Records: `~/.dsh/genui-dfx/<sessionId>.jsonl` (plugin-owned; no session-log events added).

## Known Limitations and Deferred Work

- PTC (`run_code`) sessions expose only `run_code` to the model, and nested dispatches have no tool cards — genui rendering is unavailable there. Use the `standard` preset for conversational Q&A. A plugin-owned conversation-node channel is the planned v2 fix.
- One call = one immutable surface; cross-call `updateComponents` and inline sentinel rendering inside a single assistant message are v2 candidates (DESIGN.md §9).
- Catalog is basic v1 plus the chart catalog; `minimal`, catalog pruning, and the Direct JSON format are deferred config surface.
- A2UI default theme inside a DSW-token card container; deep theme bridging is v2.
- `@a2ui/agent` is pinned at 0.2.1 (early); upgrades require rerunning fixtures and size gates.
- Client bundle sizes (gzip): main ~35 KB, lazy renderer chunk ~910 KB (includes the streaming Express compiler + ANTLR runtime), host ~465 KB. Measure and gate before publishing.

## Development

```sh
pnpm install
pnpm test        # vitest: compiler, tool, DFX, meta, toolview, budget gates
pnpm typecheck
pnpm build       # tsdown: lib/index.js (ESM host) + lib/client.js (browser factory) + lazy chunk
```

- zod split: plugin code and Typert use zod 4 (`zod4` alias on host, shell `zod` on client); A2UI packages bundle their zod 3 privately. `zod-typert` is a build-time alias (tsdown + vitest).
- Regenerate the skill body after an A2UI upgrade: `node scripts/build-skill.mjs <a2ui-repo-root>` and review the `src/skill-content.ts` diff. The artifact is committed; end users never need the A2UI repository.
- Client code changes require `pnpm build` before a running GUI picks them up (HMR watcher only covers the harness checkout).