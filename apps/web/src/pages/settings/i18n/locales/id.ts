import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "Umum",
    members: "Anggota",
    invitations: "Undangan",
    system: "Sistem",
    emoji: "Stempel",
  },
  general: "Organisasi",
  name: "Nama organisasi",
  saved: "Organisasi disimpan.",
  members: "Anggota organisasi",
  membersHelp:
    "Pemilik dan admin mengelola semua proyek. Anggota hanya melihat proyek tempat mereka ditambahkan di Anggota proyek.",
  removeConfirm: "Keluarkan {{name}} dari organisasi? Orang ini juga keluar dari semua proyek.",
  removed: "{{name}} telah dikeluarkan dari organisasi.",
  invitations: "Undangan tertunda",
  noInvitations: "Tidak ada undangan tertunda.",
  invitedBy: "Diundang oleh {{name}}",
  expires: "Berlaku hingga {{date}}",
  project: "Proyek: {{name}} ({{role}})",
  resend: "Kirim ulang",
  resent: "Undangan dikirim ulang.",
  resentLink: "Tidak ada email yang dikirim. Tautan baru telah disalin.",
  revoke: "Cabut",
  revoked: "Undangan dicabut.",
  readOnly: "Hanya pemilik dan admin yang dapat mengubah pengaturan organisasi.",
} satisfies LocaleTranslation<typeof settingsJa, "id">;
