import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "Persönliche Einstellungen",
  display: "Anzeige",
  language: "Sprache",
  languageHint: "Die Sprache der App in diesem Browser.",
  memberships: "Mitgliedschaften",
  membershipsHelp: "Die Organisation und die Projekte, denen Sie angehören, und Ihre Rolle in jedem.",
  organization: "Organisation",
  projects: "Projekte",
  open: "Öffnen",
  leave: "Verlassen",
  leaveConfirm: "{{name}} verlassen? Sie können die Projekte erst wieder öffnen, wenn Sie jemand erneut einlädt.",
  leaveLastOwner: "Sie sind der einzige Eigentümer der Organisation. Machen Sie zuerst jemand anderen zum Eigentümer.",
} satisfies LocaleTranslation<typeof accountJa, "de">;
