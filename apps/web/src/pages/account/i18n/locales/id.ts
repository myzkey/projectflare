import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "Pengaturan pribadi",
  display: "Tampilan",
  language: "Bahasa",
  languageHint: "Bahasa aplikasi di browser ini.",
  memberships: "Keanggotaan",
  membershipsHelp: "Organisasi dan proyek yang Anda ikuti, serta peran Anda di masing-masing.",
  organization: "Organisasi",
  projects: "Proyek",
  open: "Buka",
  leave: "Keluar",
  leaveConfirm: "Keluar dari {{name}}? Anda tidak bisa membuka proyeknya sampai seseorang mengundang Anda lagi.",
  leaveLastOwner: "Anda satu-satunya pemilik organisasi ini. Jadikan orang lain pemilik terlebih dahulu.",
} satisfies LocaleTranslation<typeof accountJa, "id">;
