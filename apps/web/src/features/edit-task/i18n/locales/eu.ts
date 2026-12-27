import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "Zeregin berria",
  editTask: "Editatu zeregina",
  create: "Gehitu zeregina",
  taskTitle: "Zereginaren izenburua",
  dueBeforeStart: "Epemuga hasiera-data bera edo geroagokoa izan behar da.",
  copySuffix: " (kopia)",
  draftFound: "Gorde gabeko sarrera bat duzu ({{date}}).",
  draftFoundConflict: "Gorde gabeko sarrera bat duzu ({{date}}). Harrezkero beste norbaitek aldatu du zeregina.",
  restoreDraft: "Leheneratu sarrera",
  discardDraft: "Baztertu",
  template: "Txantiloia",
  noTemplate: "Bat ere ez",
  replaceWithTemplate: "Idatzi duzuna txantiloiaren balioekin ordeztu?",
  replace: "Ordeztu",
} satisfies LocaleTranslation<typeof editTaskJa, "eu">;
