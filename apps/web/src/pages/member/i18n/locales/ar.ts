import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "العودة إلى أعضاء المؤسسة",
  profile: "الملف الشخصي",
  joined: "انضم في {{date}}",
  openAccount: "فتح الإعدادات الشخصية",
  projects: "المشاريع",
  projectsHelp: "المشاريع التي ينتمي إليها، من بين تلك التي يمكنك رؤيتها.",
  viaWorkspace: "بصفته {{role}} في المؤسسة، فهو مشرف على جميع المشاريع.",
  noProjects: "ليس في أي مشروع.",
  openTasks: "المهام المفتوحة المسندة: {{count}}",
  openTasks_zero: "المهام المفتوحة المسندة: {{count}}",
  openTasks_one: "المهام المفتوحة المسندة: {{count}}",
  openTasks_two: "المهام المفتوحة المسندة: {{count}}",
  openTasks_few: "المهام المفتوحة المسندة: {{count}}",
  openTasks_many: "المهام المفتوحة المسندة: {{count}}",
  showTasks: "عرض مهامه",
  open: "فتح",
  notFound: "هذا الشخص ليس عضوًا في المؤسسة.",
} satisfies LocaleTranslation<typeof memberPageJa, "ar">;
