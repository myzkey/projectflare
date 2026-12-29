import {
  createWikiPage,
  getWikiPage,
  getWikiRevision,
  listWikiPageTree,
  listWikiRevisions,
  moveWikiPage,
  restoreWikiRevision,
  updateWikiPage,
} from "../actions";
import type { RouteHandlers } from "./api-route";
import { readJsonObject, readOptionalJsonObject } from "./request-body";
import { json } from "./responses";

/** Wiki pages, their tree and their revisions. */
export const wikiRoutes = {
  // The pages as the tree lists them (id, parentPageId, title, revision), with or without `?fields=summary` (which
  // older clients send); the rest of a page, its body too, comes with GET /api/wiki/:pageId.
  "GET /api/projects/:projectId/wiki": async ({ env, params }) => json(await listWikiPageTree(env, params.projectId)),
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
