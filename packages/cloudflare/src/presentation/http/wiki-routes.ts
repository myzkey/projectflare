import {
  getWikiRevisionUseCase,
  listWikiPageTreeUseCase,
  listWikiRevisionsUseCase,
  moveWikiPageUseCase,
  restoreWikiRevisionUseCase,
  searchWikiPagesUseCase,
} from "@projectflare/core/application/usecases/manage-wiki";
import { createWikiUseCasePorts } from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { AccessUser } from "../../infrastructure/cloudflare/identity/access-user";
import { createWikiPage, getWikiPage, updateWikiPage } from "../actions";
import {
  presentWikiPage,
  presentWikiRevision,
  presentWikiRevisionSummaries,
  presentWikiSearchResults,
  presentWikiTree,
} from "../wiki-presenter";
import type { RouteHandlers } from "./api-route";
import { field, readJsonObject, readOptionalJsonObject } from "./request-body";
import { json } from "./responses";

/** Wiki pages, their tree and their revisions. */
export const wikiRoutes = {
  // The pages as the tree lists them (id, parentPageId, title, revision), with or without `?fields=summary` (which
  // older clients send); the rest of a page, its body too, comes with GET /api/wiki/:pageId.
  "GET /api/projects/:projectId/wiki": async ({ env, params }) => json(await listWikiPageTree(env, params.projectId)),
  // The project's pages whose title or body holds `query`, a page at a time (`limit`, `cursor`), as the MCP tool
  // projectflare.wiki.list gives them: an excerpt of each body, not the body.
  "GET /api/projects/:projectId/wiki/search": async ({ env, url, params }) => {
    const page = await searchWikiPagesUseCase(
      params.projectId,
      {
        query: url.searchParams.get("query") ?? undefined,
        limit: url.searchParams.get("limit") ?? undefined,
        cursor: url.searchParams.get("cursor") ?? undefined,
      },
      createWikiUseCasePorts(env),
    );
    return json({ ...page, items: presentWikiSearchResults(page.items) });
  },
  "POST /api/projects/:projectId/wiki": async ({ request, env, access, params }) =>
    json(await createWikiPage(env, access.user, params.projectId, await readJsonObject(request)), 201),
  "GET /api/wiki/:pageId": async ({ env, params }) => json(await getWikiPage(env, params.pageId)),
  "PATCH /api/wiki/:pageId": async ({ request, env, access, params }) =>
    json(await updateWikiPage(env, access.user, params.pageId, await readJsonObject(request))),
  "PATCH /api/wiki/:pageId/parent": async ({ request, env, params }) =>
    json(await moveWikiPage(env, params.pageId, await readJsonObject(request))),
  "GET /api/wiki/:pageId/revisions": async ({ env, params }) => json(await listWikiRevisions(env, params.pageId)),
  "GET /api/wiki/:pageId/revisions/:revisionId": async ({ env, params }) =>
    json(await getWikiRevision(env, params.pageId, params.revisionId)),
  "POST /api/wiki/:pageId/revisions/:revisionId/restore": async ({ request, env, access, params }) => {
    const body = await readOptionalJsonObject(request);
    return json(await restoreWikiRevision(env, access.user, params.pageId, params.revisionId, body));
  },
} satisfies RouteHandlers;

/** The project's pages as the tree lists them (id, parent, title, revision): the rest comes with getWikiPage. */
async function listWikiPageTree(env: Env, projectId: string) {
  return presentWikiTree(await listWikiPageTreeUseCase(projectId, createWikiUseCasePorts(env)));
}

/** Puts a wiki page under another page of its project, or at the top. */
async function moveWikiPage(env: Env, pageId: string, input: unknown) {
  const body = (input ?? {}) as { parentPageId?: string | null; beforePageId?: string | null };
  return presentWikiPage(
    await moveWikiPageUseCase(
      { pageId, parentPageId: field(body, "parentPageId") ?? null, beforePageId: field(body, "beforePageId") ?? null },
      createWikiUseCasePorts(env),
    ),
  );
}

async function listWikiRevisions(env: Env, pageId: string) {
  return presentWikiRevisionSummaries(await listWikiRevisionsUseCase(pageId, createWikiUseCasePorts(env)));
}

async function getWikiRevision(env: Env, pageId: string, revisionId: string) {
  return presentWikiRevision(await getWikiRevisionUseCase(pageId, revisionId, createWikiUseCasePorts(env)));
}

async function restoreWikiRevision(env: Env, user: AccessUser, pageId: string, revisionId: string, input: unknown) {
  const body = (input ?? {}) as { expectedRevision?: number | null };
  return presentWikiPage(
    await restoreWikiRevisionUseCase(
      { pageId, revisionId, authorUserId: user.id, expectedRevision: field(body, "expectedRevision") },
      createWikiUseCasePorts(env),
    ),
  );
}
