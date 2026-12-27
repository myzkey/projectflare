import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "Zure erakundeko administratzaileen oharrak eta ProjectFlareren eguneratzeak.",
  list: "Oharrak",
  empty: "Ez dago oharrik oraindik.",
  unread: "Irakurri gabeak",
  justNow: "Oraintxe",
  markRead: "Markatu irakurritzat",
  markAllRead: "Markatu denak irakurritzat",
  releaseTitle: "ProjectFlare eguneratu da: {{tag}}",
  releaseAvailableTitle: "ProjectFlare {{tag}} argitaratu da",
  releaseAvailableHelp: "Eguneratu Erakundearen ezarpenetako Sistema fitxatik.",
  openUpdates: "Ireki eguneratzeak",
  releaseNotes: "Bertsio-oharrak",
  system: "ProjectFlare",
  compose: "Idatzi ohar bat",
  composeTitle: "Idatzi ohar bat",
  composeHelp: "Erakundeko guztiek Oharrak atalean jasoko dute.",
  title: "Izenburua",
  titlePlaceholder: "adib. Mantentze-lanak abenduaren 28ko arratsaldean",
  body: "Xehetasunak (aukerakoa)",
  post: "Argitaratu",
  cancel: "Utzi",
  delete: "Ezabatu",
  deleteConfirm: "Ohar hau ezabatu?",
  failed: "Ezin izan da gorde: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "eu">;
