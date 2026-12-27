import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "Kembali ke anggota organisasi",
  profile: "Profil",
  joined: "Bergabung {{date}}",
  openAccount: "Buka pengaturan pribadi",
  projects: "Proyek",
  projectsHelp: "Proyek yang diikutinya, di antara proyek yang dapat Anda lihat.",
  viaWorkspace: "Sebagai {{role}} organisasi, orang ini adalah admin semua proyek.",
  noProjects: "Tidak mengikuti proyek apa pun.",
  openTasks: "{{count}} tugas terbuka yang ditugaskan",
  showTasks: "Tampilkan tugasnya",
  open: "Buka",
  notFound: "Orang ini bukan anggota organisasi.",
} satisfies LocaleTranslation<typeof memberPageJa, "id">;
