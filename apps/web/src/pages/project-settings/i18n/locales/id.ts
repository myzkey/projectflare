import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "Anggota proyek",
  help: "Pemilik dan admin organisasi adalah admin semua proyek.",
  workspaceAdmin: "{{role}} organisasi",
  add: "Tambah anggota",
  notInOrganization: "Orang yang belum ada di organisasi dapat ditambahkan setelah diundang ke sana.",
  askAdmin: "Untuk menambahkan seseorang yang belum ada di organisasi, minta admin organisasi untuk mengundangnya.",
  inviteToOrganization: "Undang ke organisasi",
  person: "Orang yang ditambahkan",
  addButton: "Tambah",
  noOneToAdd: "Semua orang di organisasi sudah ada di proyek ini.",
  added: "{{name}} telah ditambahkan.",
  removeConfirm: "Keluarkan {{name}} dari proyek ini?",
  removeHint: "Keluarkan {{name}} dari proyek ini (tetap di organisasi)",
  removed: "{{name}} telah dikeluarkan dari proyek.",
  roles: "Apa yang dapat dilakukan setiap peran",
} satisfies LocaleTranslation<typeof projectMembersJa, "id">;
