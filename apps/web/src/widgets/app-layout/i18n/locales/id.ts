import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "Masuk",
  noWorkspace: "Tidak ada organisasi",
  noProject: "Buat proyek",
  nav: {
    overview: "Ringkasan",
    plan: "Diagram Gantt",
    integrations: "Integrasi",
  },
} satisfies LocaleTranslation<typeof layoutJa, "id">;
