import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "Neues Projekt",
  details: "Details",
  name: "Projektname",
  slug: "URL",
  slugHelp: "Erreichbar unter {{path}}.",
  slugRule:
    "Kleinbuchstaben, Ziffern und Bindestriche, bis zu 50 Zeichen, nicht mit einem Bindestrich am Anfang oder Ende.",
  slugTaken: "Ein anderes Projekt verwendet diese URL bereits.",
  description: "Beschreibung",
  startsOn: "Startdatum",
  dueOn: "Enddatum",
  members: "Mitglieder",
  membersHelp: "Sie werden Admin dieses Projekts. Wählen Sie, wer mit Ihnen beitritt, und deren Rollen.",
  noOneElse: "Noch niemand sonst ist in der Organisation. Sie können später Personen einladen.",
  workspaceRole: "Organisation: {{role}}",
  adminEverywhere: "Admin aller Projekte",
  notAdded: "Nicht hinzugefügt",
  create: "Projekt erstellen",
  created: "{{name}} wurde erstellt.",
  adminsOnly: "Nur Eigentümer und Admins der Organisation können Projekte erstellen.",
} satisfies LocaleTranslation<typeof projectJa, "de">;
