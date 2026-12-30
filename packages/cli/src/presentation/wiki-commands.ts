import { CliError } from "../application/errors.ts";
import { readWikiPage, searchWiki, type WikiPage, wikiSearchMax } from "../application/server-data.ts";
import type { Command } from "./command.ts";
import { profileOption, projectOption, serverSession, sessionProject, stringOption } from "./server.ts";
import { formatTable, plain } from "./table.ts";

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
    const limitInput = stringOption(context, "limit") ?? "20";
    if (!/^[0-9]{1,3}$/.test(limitInput) || Number(limitInput) < 1 || Number(limitInput) > wikiSearchMax) {
      throw new CliError("invalid_argument", `--limit: a whole number, 1 to ${wikiSearchMax}.`);
    }
    const session = serverSession(context);
    const query = context.args.query?.trim() || undefined;
    const cursor = stringOption(context, "cursor");
    const page = await searchWiki(session.api, await sessionProject(session), {
      ...(query ? { query } : {}),
      ...(cursor ? { cursor } : {}),
      limit: Number(limitInput),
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
  const field = (label: string, value: unknown) =>
    `${`${label}:`.padEnd(10)}${plain(value === null || value === undefined || value === "" ? "-" : value)}`;
  const lines = [
    plain(page.title),
    "",
    field("Revision", page.revision),
    field("Updated", page.updatedAt),
    field("Parent", page.parentPageId),
    field("ID", page.id),
  ];
  if (typeof page.bodyMarkdown === "string" && page.bodyMarkdown.trim()) {
    lines.push("", ...page.bodyMarkdown.split(/\r?\n/).map((line) => plain(line.replaceAll("\t", "    "))));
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
