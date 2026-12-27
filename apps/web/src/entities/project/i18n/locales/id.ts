import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  name: "Nama proyek",
  description: "Deskripsi",
  create: "Buat proyek",
} satisfies LocaleTranslation<typeof projectJa, "id">;
