import { defineNamespace } from "@/shared/i18n";
import { inviteMemberEn } from "./en";
import { inviteMemberJa } from "./ja";

export const inviteMemberNs = defineNamespace(
  "inviteMember",
  {
    ja: inviteMemberJa,
    en: inviteMemberEn,
  },
  import.meta.glob("./locales/*.ts"),
);
