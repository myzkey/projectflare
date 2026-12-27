import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "Cari atau lompat ke",
  placeholder: "Cari proyek, tugas, dan halaman",
  empty: "Tidak ada yang cocok",
  pages: "Halaman",
  projects: "Proyek",
  tasks: "Tugas",
  myTasks: "Tugas saya",
  roadmap: "Peta jalan",
  inbox: "Kotak masuk",
  settings: "Pengaturan organisasi",
  account: "Akun",
  newTask: "Tugas baru",
} satisfies LocaleTranslation<typeof commandPaletteJa, "id">;
