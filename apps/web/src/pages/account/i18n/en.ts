import type { TranslationOf } from "@/shared/i18n";
import type { accountJa } from "./ja";

export const accountEn = {
  title: "Personal settings",
  display: "Display",
  language: "Language",
  languageHint: "The language of the app in this browser.",
  memberships: "Memberships",
  membershipsHelp: "The organization and projects you belong to, and your role in each.",
  organization: "Organization",
  projects: "Projects",
  open: "Open",
  leave: "Leave",
  leaveConfirm: "Leave {{name}}? You can no longer open its projects until someone invites you again.",
  leaveLastOwner: "You are the organization's only owner. Make someone else an owner first.",
} as const satisfies TranslationOf<typeof accountJa>;
