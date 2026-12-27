import { defineNamespace } from "@/shared/i18n";
import { projectMembersEn } from "./en";
import { projectMembersJa } from "./ja";

export const projectMembersNs = defineNamespace(
  "projectMembers",
  {
    ja: projectMembersJa,
    en: projectMembersEn,
  },
  import.meta.glob("./locales/*.ts"),
);
