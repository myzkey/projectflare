# AI Activity: The Claude Code Client

`projectflare activity` shares your Claude Code sessions with a project as AI Activity (#96): when a session starts,
works, waits and ends, and summaries of its stretches of work. It creates no task and needs no other AI service: the
summaries come from counts, from what you type, or from Claude in your own session when you ask it. The data model,
the receiving contract and who may read it are in [ai-activity.md](ai-activity.md). What Claude Code's hooks tell and
do not tell is in [ai-activity-claude-code-poc.md](ai-activity-claude-code-poc.md).

It is part of the CLI ([cli.md](cli.md)) and apart from its other commands: its own settings (`activity.json`) and its
own **recording token**, never a profile's. A general token is never used to report, and the recording token can do
nothing else.

## Set Up

1. In the project, an admin turns sharing on (**AI Activity** in the project's settings, or
   `PUT /api/projects/:id/ai-activity/settings {"enabled": true}`).
2. Create a recording token for that project (`POST /api/workspaces/:id/api-tokens` with
   `{"name": "Claude Code", "purpose": "ai_activity", "projectIds": ["<projectId>"]}`).
3. Save it. The token is checked, then kept in the OS credential store (or `--insecure-storage file`). It is read from
   a hidden prompt or stdin, never from the command line:

   ```sh
   projectflare activity setup --url https://pm.example.com --project <projectId>
   ```

   A token that lists other tools than the report tool is a general token, and is refused: nothing is saved.

4. Add the hooks to **your** Claude Code settings, `~/.claude/settings.json` (not a repository's): merge what this
   prints into its `hooks`. `--command` gives another way to run the CLI (`node /path/to/projectflare.js activity hook`).

   ```sh
   projectflare activity hooks
   ```

5. Turn it on. It is off until you do:

   ```sh
   projectflare activity on              # states as they change; summaries after preview and flush
   projectflare activity on --auto-send  # summaries too, as soon as a stretch of work closes
   projectflare activity status --check  # on or off, where to, what waits, the last answer, and the token
   ```

## What It Sends

| When                                                | Sent                                                                                      |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Start, a turn starts, a turn ends or waits, the end | The session's state (`active`, `idle`, `ended`), with its start and a sequence.           |
| The same state, at an event 5 minutes later         | The state again, so the page knows the session is still there.                            |
| A stretch of work closes                            | A summary: at the first turn end after 15 minutes, at a report you asked for, at the end. |

- A stretch with no turn and no tool use makes no summary. A summary is, by default, counts: "Claude Code: 3 turns" and
  "3 turns; tools: Edit ×4, Bash ×2." Nothing says what the work was about until you give it words.
- **Words for a summary**, two ways, both without another AI contract:
  - `projectflare activity flush --title "…" [--summary "…"] [--outcome "…"] [--kind implementation]` names the
    latest open stretch (or the latest waiting summary) and sends.
  - Ask Claude in the session for a report. It answers with a block that the `Stop` hook reads, and nothing else of
    its message:

    ````text
    ```projectflare-activity
    {"title": "Keyset paging", "summary": "Added paging to the session list and its tests.", "outcome": "Tests pass.", "kind": "implementation"}
    ```
    ````

- **Never sent or kept**: prompts, Claude's messages (but such a block), tool names other than Claude Code's built-in
  ones (`mcp` and `other` instead), tool inputs and outputs, commands, file contents, diffs, the working directory,
  the transcript, or the model.
- **Scrubbed** from every title, summary and outcome before it is kept: tokens and keys of common shapes, local paths
  (`[path]`), email addresses (`[email]`), and URLs but their host (`<github.com>`). This is a best effort, not a
  guarantee: read the preview.
- The session's id on the server is Claude Code's own session id: a resumed session goes on as the same one.

## Preview, Flush, Discard

```sh
projectflare activity preview   # exactly what flush would send: waiting summaries and the open stretch
projectflare activity flush     # send them, and any queued report
projectflare activity discard   # drop the waiting summaries and the open stretch, unsent
```

## Failures

- **The hook never stops Claude Code.** It prints nothing and exits 0 whatever happens: off, not set up, an unknown
  input, a busy record, an unreachable server. It runs in the background (`async`), but at `SessionEnd`, where it
  waits at most a second for the server.
- **Retries** send a report as it was queued: the same session id, sequence and activity id, so the server stores it
  once. A failure that may pass (the network, a timeout, 429, 5xx) keeps the report for the next event or `flush`.
  A refusal (400, 403, 404, 409, 410, 413: sharing off, a token revoked, a project left, a session deleted or
  too old) drops it, and
  `activity status` shows the last refusal's code.
- **Bounds**: at most 200 queued reports, none older than a day, and 100 waiting summaries; sessions not heard from for
  a week are forgotten.
- A session killed outright (`kill -9`, a crash) sends no end: the page shows it as silent.

## Stop and Uninstall

- `projectflare activity off`: nothing more is collected or sent; what was not sent is discarded.
- Changing the instance or the project (`activity setup` again) starts afresh, off: the next sessions are new on the
  server.
- `projectflare activity remove`: deletes the token, the settings and the record from this machine. Then remove the
  hooks from `~/.claude/settings.json`, and revoke the token in the web UI (Account → API tokens). The server keeps
  what was shared until it is deleted there (#98).

## Files

| File (in `~/.config/projectflare`, 0600) | Holds                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `activity.json`                          | On or off, `--auto-send`, the instance, the project, where the token is kept. No token.          |
| `activity-state.json`                    | Per session: sequence, state, the open stretch's counts; waiting summaries; queued reports.      |
| `activity-state.lock`                    | A lock while a hook writes the record (hooks run at once); a stale one is taken over after 30 s. |

The token is in the credential store, under `ai-activity:<origin>`.

## Code

`packages/cli/src/application/activity-events.ts` (the allowlist, states, scrubbing),
`activity-state.ts` (the record, stretches, the queue), `activity.ts` (the commands' work and the hook),
`adapters/node-activity.ts` (files, lock, Remote MCP), `presentation/activity-commands.ts`.
Tests: `test/cli-activity.test.ts`, against the Worker on D1 and PostgreSQL.
