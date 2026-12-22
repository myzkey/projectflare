import { defineNamespace } from "@/shared/i18n";
import { announcementsEn } from "./en";
import { announcementsJa } from "./ja";
import { announcementsOtherLocales } from "./other-locales";

export const announcementsNs = defineNamespace("announcements", {
  ja: announcementsJa,
  en: announcementsEn,
  ...announcementsOtherLocales,
});
