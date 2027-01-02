import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "Diagnostik",
  help: "Versi, status kesiapan, dan jumlah pekerjaan latar belakang, untuk dilampirkan pada laporan bug atau pertanyaan. Tidak ada yang dikirim secara otomatis: periksa, salin, lalu bagikan sendiri.",
  notAvailable: "Hanya pemilik dan admin organisasi yang disiapkan pertama yang dapat melihat diagnostik.",
  show: "Tampilkan diagnostik",
  refresh: "Muat ulang",
  preview: "Yang akan disalin",
  review:
    "Periksa sebelum membagikannya. Isinya tidak memuat nama, alamat email, URL, token, maupun isi tugas atau wiki.",
  copy: "Salin diagnostik",
  copied: "Diagnostik disalin.",
  loadFailed: "Tidak dapat mengambil diagnostik. Coba lagi.",
  report: "Laporkan masalah di GitHub",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "id">;
