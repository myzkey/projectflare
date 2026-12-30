# AI Activity: Claude Code Hooks PoC

The findings of issue #223, which AI Activity (#91) needs before its contract (#93, #95) and client (#96) are fixed: what Claude Code's hooks tell about a session, what they do not, and how far a summary can go without a separate model contract.

The PoC is in [`scripts/poc/claude-code-activity/`](../scripts/poc/claude-code-activity/) and is not part of the product: nothing in the app, the API or the database changes.

## How It Was Checked

- Claude Code 2.1.358 on macOS, Node.js 26, 2026-12-30. Hooks reference: <https://code.claude.com/docs/en/hooks>.
- Every scenario ran for real, in a scratch folder with test prompts only ("echo test-data", "write sample to note.txt"), with `claude -p` (headless) and with the interactive terminal driven by `expect`. The model was Haiku; the whole run cost a few US cents.
- Two hooks ran on every event: the PoC hook, and a lab-only hook that kept the input's key names and types, and the values of enum fields (`source`, `reason`, `notification_type`…), never other values. The tables below come from these records.
- Events also went to the mock receiver over 127.0.0.1, which refuses any field beyond the allowlist. It accepted all 111 recorded events.

## The PoC

| File              | What it does                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sanitize.ts`     | Turns a hook's input into an allowlisted event. Prompt, tool input and output, messages, `cwd`, transcript paths and the model are never copied, not even shortened. |
| `hook.ts`         | The command hook. Off unless `PROJECTFLARE_ACTIVITY_POC=1`; prints nothing and exits 0 whatever happens, so it never stops Claude.                                   |
| `session.ts`      | A session's state from its events, and activity drafts made from counts, without a model.                                                                            |
| `payload.ts`      | What a receiver would accept: the allowlist, lengths, sequence.                                                                                                      |
| `mock-publish.ts` | The stand-in receiver on 127.0.0.1. Ctrl-C prints each session's state and drafts.                                                                                   |

To run it, add the hook to a scratch folder's `.claude/settings.json` for the events in `RECORDED_EVENTS`, with `"command": "node <repo>/scripts/poc/claude-code-activity/hook.ts"`, and set `PROJECTFLARE_ACTIVITY_POC=1` and `PROJECTFLARE_ACTIVITY_POC_DIR=<dir>` (and `PROJECTFLARE_ACTIVITY_POC_URL=http://127.0.0.1:8799/events` with `node scripts/poc/claude-code-activity/mock-publish.ts` running). Tests: `test/claude-code-activity-poc.test.ts`.

An event as recorded:

```json
{ "event": "Stop", "client_session_id": "a378b5fe-…", "at": "2026-12-30T03:48:21.020Z", "chars": 129, "sequence": 7 }
```

## Events

"Seen" means it fired in a real run here; "docs" means only the reference says so.

| Event                | Seen | Kept by the PoC                                           | When it fired                                                                                                                                                     |
| -------------------- | ---- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SessionStart`       | yes  | `source`: startup, resume, fork, clear, compact           | Start; `--resume`; `--fork-session`; after `/clear`; after compaction.                                                                                            |
| `UserPromptSubmit`   | yes  | prompt length                                             | Each prompt, **and each background task result delivered to Claude** (no field tells them apart).                                                                 |
| `PreToolUse`         | yes  | built-in tool name, else `mcp` or `other`                 | Before each tool call, in subagents too (`agent_id` set).                                                                                                         |
| `PostToolUse`        | yes  | the same                                                  | After each tool call that finished. **Not** for a call interrupted by Esc or a signal.                                                                            |
| `PostToolUseFailure` | docs | the same                                                  | —                                                                                                                                                                 |
| `Stop`               | yes  | final message length; `background_tasks` count            | Once per turn, not at session end. Can fire while a background subagent still runs (`background_tasks`).                                                          |
| `StopFailure`        | docs | `error` (rate_limit, billing_error…)                      | —                                                                                                                                                                 |
| `Interrupt`          | yes  | `source` (user)                                           | Esc during a tool call: `source: user`, `reason: stop`, `via: terminal`. No `Stop` follows.                                                                       |
| `Notification`       | yes  | `notification_type`                                       | `idle_prompt` 60 seconds after a turn ended with nobody typing. `permission_prompt` not seen.                                                                     |
| `SubagentStart/Stop` | yes  | that it is a subagent; `internal` when `agent_type` is "" | Agent tool calls. Also Claude Code's own helpers, with an empty `agent_type` and no `SubagentStart`: compaction's summary and the prompt suggestion after a turn. |
| `PreCompact`         | yes  | `trigger` (manual)                                        | `/compact`; then an internal `SubagentStop` and `SessionStart` with `source: compact`, same session id.                                                           |
| `SessionEnd`         | yes  | `reason`                                                  | `/exit`: `prompt_input_exit`. `/clear`: `clear`. End of `claude -p`, SIGTERM, SIGINT, SIGHUP (terminal closed): `other`.                                          |

Fields that every input carries and the PoC never keeps: `transcript_path`, `cwd`, `scratchpad_dir`, `prompt_id`, `permission_mode`, and from tool events on, `model`, `effort` and `context_window`. In `claude -p` the `SessionStart` input carried only `session_id`, `transcript_path`, `cwd`, `hook_event_name` and `source`; a resumed session's added `seconds_since_last_response`, `context_tokens`, `prompt_cache_likely_expired` and `estimated_cache_write_usd`.

## Sessions

| Case                       | What the hooks show                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Normal turn                | `UserPromptSubmit` → tool events → `Stop`. The person is now awaited.                                                                       |
| Waiting                    | Nothing until `Notification: idle_prompt` after 60 s; then nothing more. A session can stay open and silent for days.                       |
| Long tool call             | Nothing between `PreToolUse` and `PostToolUse`: 26 s of silence for a 25 s command. Silence alone cannot tell working from gone.            |
| Concurrent sessions        | Separate `session_id`s, events interleaved; each session's own sequence stayed in order.                                                    |
| Resume (`--resume`)        | **The same `session_id`** after its `SessionEnd`: `SessionStart` with `source: resume`. An ended client session comes back.                 |
| Fork, `/clear`             | A new `session_id` (`source: fork` / `clear`); `/clear` ends the old one with `reason: clear`. No field names the previous id.              |
| Compaction                 | Same session id; `SessionStart` with `source: compact`.                                                                                     |
| Interrupt (Esc)            | `Interrupt`, no `PostToolUse`, no `Stop`. The person is awaited.                                                                            |
| SIGTERM, SIGINT, SIGHUP    | `SessionEnd` with `reason: other` and no `Stop` before it: distinguishable from a normal end (`Stop` then `SessionEnd`) only by that order. |
| SIGKILL, crash, power loss | **Nothing.** The last event stays the last; the session looks active forever unless the receiver times it out.                              |

The state the PoC derives (`session.ts`): `active` after a prompt or tool event, or after a `Stop` with background tasks running; `idle` after `Stop`, `Interrupt`, `StopFailure`, `idle_prompt` or `SessionStart`; `ended` after `SessionEnd`. Subagent stops leave it alone.

## Timers

The 5-minute state reports of #91 cannot come from hooks alone: no event fires during a long tool call or while the person is away. Options:

1. **The receiver derives it (recommended).** It keeps `last_seen_at` and shows `active` older than a threshold (say 10 minutes) as "no recent report" rather than active, and `idle` older than its own threshold likewise. No client process stays running, and SIGKILL is covered as well.
2. A heartbeat process started by an `async` `SessionStart` hook and stopped at `SessionEnd`: a resident process per session, which #223 leaves out, and which SIGKILL orphans.
3. Heartbeats only on events (what the PoC does): honest, but silent exactly when it matters.

## Summaries Without Another Model

| Approach                                  | Extra cost                                         | Result                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Drafts from counts (`activityDrafts`)     | none                                               | "2 turn(s): Edit ×2, Bash ×1" over windows of up to 15 minutes, closed only where Claude waits for the person. Safe, but says nothing of the work. Background results counted as prompts inflate the turn count.                                                                                                                           |
| **Explicit report on request (verified)** | the tokens of one turn in the person's own session | The person asks; Claude replies with a ` ```projectflare-activity ` block of JSON (`title`, `summary`, `outcome`, `kind`); the `Stop` hook reads it from `last_assistant_message`, keeps those four fields within 120 / 1,000 / 300 characters and drops the rest. Worked on the first try with Haiku (US$0.004). No other output is read. |
| `prompt` or `agent` hooks                 | a model call per event                             | Billed calls on every turn, outside the person's view. Not adopted.                                                                                                                                                                                                                                                                        |
| Reading `transcript_path`                 | none                                               | The transcript holds everything (prompts, outputs) and its format is internal. Not adopted.                                                                                                                                                                                                                                                |

The safe minimum: drafts from counts, shown to the person as a preview, sent only after they give it a title or ask Claude for a report (a manual flush). A report is self-reported text and may still name things; the preview is where the person sees it before it leaves the machine.

## For #93 (Data Model)

- `UNIQUE(project_id, actor_user_id, client_session_id)` fits: concurrent sessions have their own ids, and a resumed session keeps its id.
- **`ended` is not terminal for a client session id**: a resume brings the same id back after `SessionEnd`. Either a new report after `ended` reopens the session (clearing `ended_at`), or the receiver refuses it and the client starts a new id. Reopening matches what the person sees ("the same conversation").
- `/clear` and `--fork-session` give new ids with no link to the old one; a "continued from" link would need the client to remember the previous id itself.
- The tool kinds worth keeping are few (Bash, Edit, Read, Write, Grep, Glob, Agent, WebFetch, WebSearch, mcp, other); the counts are enough for drafts.

## For #95 (Receiving Contract)

- Send state on transitions, not per tool call: one short turn with two tool calls produced 8 events in 4 seconds. `active` on the first prompt or tool event, `idle` at `Stop` without background tasks, at `Interrupt` and at `idle_prompt`, `ended` at `SessionEnd`.
- `last_state_sequence`: a per-session counter on the client works (the PoC keeps one in a file under a lock; hooks are separate processes and can run at once). It survives a resume on the same machine, not on another.
- Refuse unknown fields, and add a version: the strict mock caught a field the client started sending (`background`), as it should, but a client upgrade must not lose reports. A `schema` number in each payload lets the receiver accept an older or newer one deliberately.
- Show silence as unknown: see "Timers". SIGKILL leaves no end.
- An activity's `client_activity_id` can be the session id and the sequence of its first event; a resend carries the same.
- Proposed lengths: title 120, summary 1,000, outcome 300 characters; `kind` from the list in #91, unknown values as `other`.

## For #96 (Client)

- Register in the user's settings (not the repository's), off by default, and keep the hook fast and silent: it took 60–80 ms a run here, always exits 0 and prints nothing. `SessionEnd` hooks share a 1.5-second budget.
- Run the hook with `async: true` except at `SessionEnd`, so a slow network never delays a turn; queue failed sends locally and retry at the next event.
- Do not read prompts, tool inputs or outputs, the transcript or `cwd`. Map the project from configuration the person chose, not from the path.
- Treat `UserPromptSubmit` as "a turn started", not "the person typed": background results arrive the same way.
- Ignore internal subagents (empty `agent_type`) for anything but "Claude Code was busy".
- Offer a manual flush and preview: show the draft, let the person give a title or ask Claude for a report, then send.

## Not Verified

`PostToolUseFailure`, `StopFailure`, `Notification: permission_prompt`, exit by Ctrl-C twice (the second Ctrl-C did not reach the session here), automatic compaction, worktrees, `async` hooks, Windows and Linux, cloud and remote sessions, a crash of Claude Code itself (as opposed to SIGKILL), and sending while offline.
