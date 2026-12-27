import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "Undang anggota",
  title: "Undang ke organisasi",
  project: "Proyek yang diikuti (opsional)",
  noProject: "Tidak ada (hanya organisasi)",
  email: "Alamat email yang diundang",
  send: "Kirim undangan",
  sent: "Undangan dikirim ke {{email}}.",
  added: "{{email}} telah ditambahkan ke proyek.",
  notSent: "Tidak ada email yang dikirim. Kirim tautan ini ke {{email}} (berlaku hingga {{date}}).",
  link: "Tautan undangan",
  copy: "Salin",
  copied: "Tautan undangan disalin.",
  hint: "Orang yang diundang bergabung saat masuk dengan alamat email ini. Kebijakan Cloudflare Access Anda harus mengizinkan alamat ini (atau domainnya) masuk terlebih dahulu.",
  accessGuide: "Cara mengizinkannya di Access",
} satisfies LocaleTranslation<typeof inviteMemberJa, "id">;
