import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "أعضاء المشروع",
  help: "مالكو المؤسسة ومشرفوها مشرفون على جميع المشاريع.",
  workspaceAdmin: "{{role}} في المؤسسة",
  add: "إضافة أعضاء",
  notInOrganization: "يمكن إضافة من ليسوا في المؤسسة بعد بمجرد دعوتهم إليها.",
  askAdmin: "لإضافة شخص ليس في المؤسسة بعد، اطلب من مشرف المؤسسة دعوته.",
  inviteToOrganization: "الدعوة إلى المؤسسة",
  person: "الشخص المراد إضافته",
  addButton: "إضافة",
  noOneToAdd: "كل من في المؤسسة موجود بالفعل في هذا المشروع.",
  added: "تمت إضافة {{name}}.",
  removeConfirm: "إزالة {{name}} من هذا المشروع؟",
  removeHint: "إزالة {{name}} من هذا المشروع (يبقى في المؤسسة)",
  removed: "تمت إزالة {{name}} من المشروع.",
  roles: "ما يمكن لكل دور فعله",
} satisfies LocaleTranslation<typeof projectMembersJa, "ar">;
