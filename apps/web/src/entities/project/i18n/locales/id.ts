import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "Proyek baru",
  details: "Detail",
  name: "Nama proyek",
  slug: "URL",
  slugHelp: "Dibuka di {{path}}.",
  slugRule: "Huruf kecil, angka, dan tanda hubung, maksimal 50 karakter, tidak diawali atau diakhiri tanda hubung.",
  slugTaken: "URL ini sudah dipakai proyek lain.",
  description: "Deskripsi",
  startsOn: "Tanggal mulai",
  dueOn: "Tanggal selesai",
  members: "Anggota",
  membersHelp: "Anda menjadi admin proyek ini. Pilih siapa yang bergabung bersama Anda, beserta perannya.",
  noOneElse: "Belum ada orang lain di organisasi. Anda dapat mengundang orang nanti.",
  workspaceRole: "{{role}} organisasi",
  adminEverywhere: "Admin semua proyek",
  notAdded: "Tidak ditambahkan",
  create: "Buat proyek",
  created: "{{name}} telah dibuat.",
  adminsOnly: "Hanya pemilik dan admin organisasi yang dapat membuat proyek.",
} satisfies LocaleTranslation<typeof projectJa, "id">;
