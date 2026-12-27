import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "Profil",
  name: "Nama tampilan",
  nameHint: "Ditampilkan pada tugas yang ditugaskan kepada Anda, komentar Anda, dan daftar anggota.",
  email: "Email",
  emailHint: "Email yang Anda gunakan untuk masuk melalui Cloudflare Access. Tidak dapat diubah di sini.",
  saved: "Profil disimpan.",
  invalidName: "Masukkan nama tampilan sepanjang 1 hingga 80 karakter.",
} satisfies LocaleTranslation<typeof editProfileJa, "id">;
