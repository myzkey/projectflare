import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "Ekspor",
  description:
    "Unduh data proyek ini sebagai ZIP: tugas (CSV dan JSON), komentar, riwayat, wiki (Markdown), anggota, dan pengaturan.",
  withFiles: "Sertakan lampiran",
  download: "Unduh ZIP",
  working: "Mengekspor…",
  progress: "{{kind}}: {{done}}/{{total}}",
  done: "{{name}} telah diunduh",
  failed: "Proyek tidak dapat diekspor",
} satisfies LocaleTranslation<typeof exportProjectJa, "id">;
