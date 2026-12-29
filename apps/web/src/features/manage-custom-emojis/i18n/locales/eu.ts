import type { LocaleTranslation } from "@/shared/i18n";
import type { customEmojiJa } from "../ja";

export default {
  title: "Zigiluak",
  help: "Erakundearen emoji propioak, iruzkinei erreakzioa emateko. Kide guztiek gehi ditzakete; gehitu zuenak edo administratzaile batek bakarrik ezaba dezake.",
  name: "Izena",
  nameHelp: "Letra xeheak, zenbakiak, - eta _ (gehienez 32). Utzi hutsik fitxategiaren izena erabiltzeko.",
  upload: "Igo irudia",
  fileHint: "PNG, GIF, WebP edo JPEG, gehienez 256 KB",
  empty: "Oraindik ez dago zigilurik.",
  addedBy: "{{name}}(e)k gehitua, {{date}}",
  delete: "Ezabatu",
  deleteConfirm: "{{name}} ezabatu? Haren erreakzioak ere kenduko dira.",
  added: "{{name}} gehitu da",
  deleted: "{{name}} ezabatu da",
} satisfies LocaleTranslation<typeof customEmojiJa, "eu">;
