# Wiki Editing: No Lost Work

## Conflicts

Every wiki page has a `revision` number. The editor sends the revision it started from as `expectedRevision`:

- the same as the server's: saved as revision + 1;
- older: `409 wiki_revision_conflict` with `currentRevision` and the current title and body. Nothing is written.

The server checks twice: in the use case, and again in the guarded `UPDATE … WHERE revision = ?` that writes the page and its revision row in one transaction, so a save landing in between also conflicts. Saving without a change makes no revision. Clients that send no `expectedRevision` keep the old behaviour (the edit applies to the current revision).

On a conflict the editor keeps your edit as a draft and shows the differences from the latest version, with three choices: overwrite with yours, load the latest version, or keep editing.

Restoring an earlier version (`POST /api/wiki/:id/revisions/:revisionId/restore`) saves it as a new revision; history is never rewritten. A page keeps its newest 50 revisions, and at most 5,000,000 characters of them: older ones are deleted when a save passes either (see [Limits](./limits.md#wiki)). The history list (`GET /api/wiki/:id/revisions`) has no bodies; comparing a version reads it and the one before it (`GET /api/wiki/:id/revisions/:revisionId`).

## Drafts

While you type, the edit is saved to IndexedDB (`projectflare-drafts`). When the tab is hidden or closed it is also written synchronously to `localStorage`, because IndexedDB writes may not finish while a page unloads. When the page is opened again, the newer copy is offered back:

| Draft compared with the server        | What happens                                      |
| ------------------------------------- | ------------------------------------------------- |
| Same title and body                   | Deleted silently.                                 |
| Different, same base revision         | "You have an unsaved draft" — restore or discard. |
| Different, and the page changed since | Offered too; saving it shows the differences.     |

Drafts are deleted once saved. The wiki page form and the task form keep their drafts through one hook, `useDraft` (`apps/web/src/shared/lib/use-draft.ts`): it saves 600 ms after the last change, writes the `localStorage` copy on `pagehide` and when the tab is hidden, and offers a found draft back; each form maps its own fields to a draft.

## Markdown Round Trips

`test/markdown-lossless.test.ts` loads each fixture into the editor and exports it again: the Markdown must come back byte for byte, and stay stable on a second pass. Known differences are listed in the test with their exact output, so a fix or a new loss shows up there. Today: a `<` in text is exported as `&#60;` (the rendered page is the same).

Add a fixture whenever the editor gains a node or a Markdown transformer.

## Tasks: Changes at the Same Time

Every task has a `version`, raised by each change. A change is written with `UPDATE … SET …, version = version + 1` guarded on the version it read, and only the fields that really change are written, with one `task_events` row each, in the same transaction. A guard that does not hold fails the statement, so the change and its events are written together or not at all.

- Without `expectedVersion` (the API's default; MCP, webhooks and automations too), a change that lost the race is applied again to the latest task, up to three times: changes to different fields are all kept, and for the same field the last write wins. After three tries: `409 task_version_conflict`.
- With `expectedVersion` (`PATCH /api/tasks/:id`, MCP `projectflare.tasks.update`), a task changed since is not changed: `409 task_version_conflict` with `currentVersion` and the current `task`. Nothing is written. It is read by `parseTaskVersion` (`core/domain/task.ts`): a whole number from 1 to 2,147,483,647, as a number or as text ("3"); null, "" or left out is none. Anything else is `400 invalid_expected_version` with `field: "expectedVersion"`. A bulk change (`PATCH /api/projects/:id/tasks`) ignores it. Its tasks are written together, all or nothing: one changed by someone else in between makes the whole change start again on the latest tasks (other fields' changes are kept), and after three tries it is `409 task_version_conflict` with that task, no task changed. Until this version a bulk change wrote one task after another, and a task that failed left the ones before it changed.
- The edit form sends only the fields it changed, so a field someone else changed while the form was open is not put back. It sends them with the `expectedVersion` it opened. On a `409 task_version_conflict` it compares the returned task with what it opened (`conflictingTaskFields`, `core/domain/task-edit-conflict.ts`): if someone else changed a field this edit changed too, to another value, the conflict is shown ("Someone else changed this task. Reload it and try again.") and their value is kept. If they changed only other fields, the edit is sent again against the current version, up to three times, and both changes are kept.
- Data that comes in after the form opens (the project's statuses, the task's description, a `?template=`, the task "Duplicate" copies, the task list a `?parent=` names) does not reset the form. A field not typed in or chosen yet takes the value that came; what was typed stays.
- The edit form is not shown until the task it edits is known (the project's tasks may still be loading): a loading state first, then the form, or "This task no longer exists."
- Giving a task a parent (or a new task one) also raises the project's `task_tree_version` under the same guard, so two such changes checked against the same tree cannot both be written: no cycle, no nesting past the limit. The check reads only the part of the tree it depends on, not the project's tasks: the new parent and the tasks above it (its depth, and a cycle), and the moved tasks with the tasks below them (how deep the moved subtree goes), with one recursive query (`TaskRepository.treeAround`, walking up by the primary key and down through `tasks_parent_task_id_idx`, `migrations/0041_task_parent_index.sql`; each step keeps to the project without letting SQLite walk an index on `project_id` alone, which read every task of the project: rows read stay near the tree's size, `test/task-write-reads.test.ts`). The rules themselves (no cycle, at most three levels, the parent in the same project) are in `domain/task-tree.ts`, which `manage-tasks.ts` calls.
- A change that changes nothing writes nothing: no new version, no event.
