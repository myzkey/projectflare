import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "Belum ditugaskan",
  workspaceRole: {
    owner: "Pemilik",
    admin: "Admin",
    member: "Anggota",
  },
  projectRole: {
    admin: "Admin",
    editor: "Editor",
    viewer: "Pembaca",
  },
  projectRoleHelp: {
    admin: "Mengelola pengaturan, anggota, status, dan integrasi proyek, serta mengekspornya.",
    editor: "Membuat dan menyunting tugas, komentar, dan halaman wiki.",
    viewer: "Hanya dapat melihat.",
  },
  you: "Anda",
  role: "Peran",
  projectRoleLabel: "Peran di proyek",
  remove: "Keluarkan",
  error: {
    forbidden: "Anda tidak memiliki izin untuk melakukan ini.",
    owner_required: "Hanya pemilik yang dapat menambah atau mengubah pemilik.",
    last_owner: "Organisasi memerlukan setidaknya satu pemilik.",
    already_member: "Orang ini sudah ada di organisasi.",
    invalid_email: "Masukkan alamat email yang valid.",
    invitation_email_mismatch: "Masuk dengan alamat email yang diundang.",
    invitation_not_found: "Undangan tidak ditemukan atau sudah kedaluwarsa.",
  },
  mention: {
    label: "Orang",
    empty: "Tidak ada orang yang cocok",
  },
} satisfies LocaleTranslation<typeof memberJa, "id">;
