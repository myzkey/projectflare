import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "Pengaturan proyek",
  breadcrumb: "Anda di sini",
  overview: "Ringkasan",
  tabs: {
    general: "Umum",
    milestones: "Milestone",
    categories: "Kategori",
    templates: "Templat",
    recurrences: "Berulang",
    members: "Anggota",
    integrations: "Integrasi",
    plugins: "Plugin",
    statuses: "Status",
    import: "Impor",
    export: "Ekspor",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "id">;
