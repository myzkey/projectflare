import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "Keluar",
  leaveConfirm: "Keluar dari {{name}}? Anda tidak bisa membuka proyeknya sampai seseorang mengundang Anda lagi.",
  leaveLastOwner: "Anda satu-satunya pemilik organisasi ini. Jadikan orang lain pemilik terlebih dahulu.",
} satisfies LocaleTranslation<typeof accountJa, "id">;
