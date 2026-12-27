import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingJa } from "../ja";

export default {
  checklistTitle: "Memulai",
  checklistProgress: "{{done}} dari {{total}} selesai",
  hideChecklist: "Sembunyikan",
  done: "Selesai",
  sampleTitle: "Hapus proyek contoh",
  sampleHelp: "“{{name}}” ada untuk dicoba-coba. Hapus beserta tugas dan wikinya setelah tidak diperlukan lagi.",
  removeSample: "Hapus",
  removeSampleConfirm:
    "Ini menghapus “{{name}}” beserta tugas, wiki, dan filenya. Tindakan ini tidak dapat dibatalkan.",
  removeSampleConfirmButton: "Hapus",
  cancel: "Batal",
  sampleRemoved: "Proyek contoh telah dihapus.",
  projectTitle: "Buat proyek pertama Anda",
  projectHelp: "Tempat pekerjaan tim Anda berkumpul. Cukup dengan nama untuk memulai.",
  createProject: "Buat",
  inviteTitle: "Undang tim Anda",
  inviteHelp: "Undang orang melalui email. Jika email tidak dapat dikirim, Anda dapat membagikan tautan undangan.",
  invite: "Undang",
  updatesTitle: "Bersiap untuk pembaruan",
  updatesHelp: "Daftarkan deploy hook sekali, dan rilis baru dapat dipasang dari layar admin.",
  openUpdates: "Buka pengaturan",
  welcomeTitle: "Selamat datang di {{workspace}}",
  welcomeHelp: "Tiga tempat untuk memulai pekerjaan tim Anda di ProjectFlare:",
  welcomeMyTasks: "Tugas saya: tugas yang ditugaskan kepada Anda, yang tenggatnya paling dekat lebih dulu.",
  welcomeMentions: "Notifikasi: @sebutan dan penugasan. Tulis “@nama” dalam komentar untuk memberi tahu seseorang.",
  welcomeProfile: "Pengaturan pribadi: nama tampilan dan bahasa Anda.",
  openProfile: "Buka pengaturan pribadi",
  start: "Mulai",
} satisfies LocaleTranslation<typeof onboardingJa, "id">;
