/** The built-in page templates, in the order offered; their text is in the wikiTemplates namespace. */
export const wikiTemplateIds = ["minutes", "adr", "procedure", "retrospective", "spec", "incident"] as const;
export type WikiTemplateId = (typeof wikiTemplateIds)[number];

export function isWikiTemplateId(value: unknown): value is WikiTemplateId {
  return typeof value === "string" && (wikiTemplateIds as readonly string[]).includes(value);
}
