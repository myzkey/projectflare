import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingPageJa } from "../ja";

export default {
  progress: "Langkah {{step}} dari {{total}}",
  organizationTitle: "Selamat datang di ProjectFlare",
  organizationHelp: "Pertama, beri nama organisasi tim Anda dan diri Anda. Keduanya dapat diubah nanti di pengaturan.",
  language: "Bahasa / Language",
  languageHelp: "Bahasa aplikasi di browser ini. Anda dapat mengubahnya nanti di Pengaturan pribadi.",
  organizationName: "Nama organisasi",
  organizationPlaceholder: "mis. PT Contoh",
  yourName: "Nama tampilan Anda",
  yourNameHelp: "Ditampilkan pada tugas yang ditugaskan kepada Anda dan pada komentar Anda.",
  sampleTitle: "Proyek contoh",
  sampleHelp: "“{{name}}” berisi contoh tugas, diagram Gantt, dan halaman wiki.",
  sampleChoice: "Apa yang harus dilakukan dengan contoh ini?",
  keepSample: "Simpan untuk dicoba (dapat dihapus nanti)",
  removeSample: "Hapus dan mulai dari kosong",
  projectTitle: "Buat proyek pertama Anda",
  projectHelp: "Tempat pekerjaan tim Anda berkumpul. Cukup dengan nama; tanggal dan anggota bisa menyusul.",
  projectName: "Nama proyek",
  projectPlaceholder: "mis. Desain ulang situs web",
  inviteTitle: "Undang tim Anda",
  inviteHelp:
    "Undang orang yang bekerja dengan Anda melalui email. Anda juga dapat mengundang nanti dari Pengaturan organisasi → Undangan.",
  invitedSoFar: "Diundang ({{count}}): {{emails}}",
  unsentInvite: "Alamat yang Anda ketik belum diundang. Tekan “Kirim undangan”, atau kosongkan untuk melanjutkan.",
  next: "Berikutnya",
  back: "Kembali",
  skip: "Lewati",
  finish: "Mulai",
  saving: "Menyimpan…",
  failed: "Tidak dapat menyimpan: {{message}}",
} satisfies LocaleTranslation<typeof onboardingPageJa, "id">;
