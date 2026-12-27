import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "Ny oppgave",
  editTask: "Rediger oppgave",
  create: "Legg til oppgave",
  taskTitle: "Oppgavetittel",
  dueBeforeStart: "Forfallsdatoen må være samme dag som eller etter startdatoen.",
  copySuffix: " (kopi)",
  draftFound: "Du har ulagret inndata fra {{date}}.",
  draftFoundConflict: "Du har ulagret inndata fra {{date}}. Oppgaven er endret av noen andre siden da.",
  restoreDraft: "Gjenopprett inndata",
  discardDraft: "Forkast",
  template: "Mal",
  noTemplate: "Ingen",
  replaceWithTemplate: "Erstatte det du har skrevet, med malens verdier?",
  replace: "Erstatt",
} satisfies LocaleTranslation<typeof editTaskJa, "nb">;
