import type { ProjectExportCursor, ProjectExportKind } from "../domain/project-export";

export type ProjectExportRow = Record<string, unknown>;

export type ProjectExportRepository = {
  /**
   * The project's rows of a kind. Paged kinds are ordered by id (comments by their task's id, wiki revisions by their
   * page's id, then their own) and start after `after`; the others come whole and ignore the page.
   */
  rows(
    projectId: string,
    kind: ProjectExportKind,
    page: { after: ProjectExportCursor | null; limit: number },
  ): Promise<ProjectExportRow[]>;
  counts(projectId: string): Promise<Record<ProjectExportKind, number>>;
};
