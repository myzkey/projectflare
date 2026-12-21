import type { TranslationOf } from "@/shared/i18n";
import type { projectMembersJa } from "./ja";

export const projectMembersEn = {
  tabs: {
    members: "Members",
    add: "Add from organization",
    roles: "Roles",
  },
  title: "Project members",
  help: "The organization's owners and admins are admins of every project.",
  workspaceAdmin: "Organization {{role}}",
  add: "Add organization members",
  person: "Person to add",
  addButton: "Add",
  noOneToAdd: "Everyone in the organization is already in this project.",
  added: "{{name}} was added.",
  removeConfirm: "Remove {{name}} from this project?",
  removed: "{{name}} was removed from the project.",
  roles: "What each role can do",
} as const satisfies TranslationOf<typeof projectMembersJa>;
