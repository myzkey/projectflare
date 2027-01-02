import { CliError } from "../application/errors.ts";
import { readWikiPage, searchWiki, type WikiPage, wikiSearchMax } from "../application/server-data.ts";
import type { Command } from "./command.ts";
import { profileOption, projectOption, limitOption, serverSession, sessionProject, stringOption } from "./server.ts";
import { bodyLines, fieldRow, formatTable, plain } from "./table.ts";

/**
 * `projectflare wiki ...`: a project's wiki pages as the server gives them (docs/cli.md#wiki-search). Reading only:
 * what a page holds and who may see it is the server's.
 */

const wikiSearchCommand: Command = {
  name: "wiki search",
  summary: "Find the project's wiki pages by title or text; one page of results at a time",
  positionals: [{ name: "query", description: "The words to find; none lists every page", variadic: true }],
  options: {
    profile: profileOption,
    project: projectOption,
    limit: { type: "string", valueName: "n", description: `How many pages, 1 to ${wikiSearchMax} (default 20)` },
    cursor: { type: "string", valueName: "cursor", description: "The next page, as the last one gave it" },
  },
  async run(context) {
    const limit = limitOption(context, wikiSearchMax);
    const session = serverSession(context);
    const query = context.args.query?.trim() || undefined;
    const cursor = stringOption(context, "cursor");
    const page = await searchWiki(session.api, await sessionProject(session), {
      ...(query ? { query } : {}),
      ...(cursor ? { cursor } : {}),
      limit,
      signal: context.signal,
    });
    const text = page.items.length
      ? [
          formatTable(
            ["ID", "UPDATED", "TITLE"],
            page.items.map((item) => [item.id, String(item.updatedAt ?? "-"), item.title]),
          ),
          ...(page.nextCursor ? ["", `More: --cursor ${page.nextCursor}`] : []),
        ].join("\n")
      : query
        ? `No wiki pages hold "${plain(query)}".`
        : "No wiki pages.";
    return { data: page, text };
  },
};

/** A page for people: its title, its fields, then its Markdown line by line. */
function formatPage(page: WikiPage): string {
  const lines = [
    plain(page.title),
    "",
    fieldRow("Revision", page.revision, 10),
    fieldRow("Updated", page.updatedAt, 10),
    fieldRow("Parent", page.parentPageId, 10),
    fieldRow("ID", page.id, 10),
  ];
  if (typeof page.bodyMarkdown === "string" && page.bodyMarkdown.trim()) {
    lines.push("", ...bodyLines(page.bodyMarkdown));
  }
  return lines.join("\n");
}

const wikiViewCommand: Command = {
  name: "wiki view",
  summary: "Show one wiki page with its Markdown",
  positionals: [{ name: "page", description: "The page's id (wiki search lists them)", required: true }],
  options: { profile: profileOption },
  async run(context) {
    const pageId = (context.args.page ?? "").trim();
    if (!pageId) throw new CliError("missing_argument", "page: give the page's id; wiki search lists them.");
    const page = await readWikiPage(serverSession(context).api, pageId, context.signal);
    return { data: page, text: formatPage(page) };
  },
};

export const wikiCommands: readonly Command[] = [wikiSearchCommand, wikiViewCommand];
