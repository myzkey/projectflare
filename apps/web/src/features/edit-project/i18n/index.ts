import { defineNamespace } from "@/shared/i18n";
import { editProjectEn } from "./en";
import { editProjectJa } from "./ja";

export const editProjectNs = defineNamespace(
  "editProject",
  { ja: editProjectJa, en: editProjectEn },
  import.meta.glob("./locales/*.ts"),
);
