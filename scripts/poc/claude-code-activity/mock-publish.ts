/**
 * PoC for issue #223: a stand-in for the AI Activity receiver, on 127.0.0.1 only. It accepts the hook's events,
 * refuses any that carry more than the allowlist, and prints what it holds at the end.
 *
 *   node scripts/poc/claude-code-activity/mock-publish.ts [port]     (default 8799; Ctrl-C prints the summary)
 */
import { createServer } from "node:http";
import { activityDrafts, type SequencedEvent, summarizeSession } from "./session.ts";
import { MAX_BODY, refusal } from "./payload.ts";

const events: SequencedEvent[] = [];
const refused: string[] = [];

const server = createServer((request, response) => {
  if (request.method !== "POST") return void response.writeHead(405).end();
  let body = "";
  request.on("data", (chunk) => {
    body += chunk;
    if (body.length > MAX_BODY) request.destroy();
  });
  request.on("end", () => {
    let payload: unknown;
    try {
      payload = JSON.parse(body);
    } catch {
      payload = undefined;
    }
    const reason = refusal(payload);
    if (reason) {
      refused.push(reason);
      return void response.writeHead(422).end(reason);
    }
    events.push(payload as SequencedEvent);
    response.writeHead(204).end();
  });
});

server.listen(Number(process.argv[2] ?? 8799), "127.0.0.1");

process.on("SIGINT", () => {
  const bySession = new Map<string, SequencedEvent[]>();
  for (const event of events)
    bySession.set(event.client_session_id, [...(bySession.get(event.client_session_id) ?? []), event]);
  for (const [, sessionEvents] of bySession) {
    console.log(JSON.stringify({ session: summarizeSession(sessionEvents), drafts: activityDrafts(sessionEvents) }));
  }
  console.log(JSON.stringify({ accepted: events.length, refused }));
  server.close();
  process.exit(0);
});
