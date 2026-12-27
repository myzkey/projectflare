import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "اعضای پروژه",
  help: "مالکان و مدیران سازمان، مدیر همهٔ پروژه‌ها هستند.",
  workspaceAdmin: "{{role}} سازمان",
  add: "افزودن اعضا",
  notInOrganization: "کسانی که هنوز در سازمان نیستند، پس از دعوت به آن قابل افزودن‌اند.",
  askAdmin: "برای افزودن کسی که هنوز در سازمان نیست، از یکی از مدیران سازمان بخواهید او را دعوت کند.",
  inviteToOrganization: "دعوت به سازمان",
  person: "شخص برای افزودن",
  addButton: "افزودن",
  noOneToAdd: "همهٔ اعضای سازمان از قبل در این پروژه هستند.",
  added: "{{name}} افزوده شد.",
  removeConfirm: "{{name}} از این پروژه حذف شود؟",
  removeHint: "حذف {{name}} از این پروژه (در سازمان باقی می‌ماند)",
  removed: "{{name}} از پروژه حذف شد.",
  roles: "هر نقش چه کارهایی می‌تواند بکند",
} satisfies LocaleTranslation<typeof projectMembersJa, "fa">;
