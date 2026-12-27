import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "Bergabung dengan {{workspace}}",
  invitedBy: "{{name}} mengundang Anda.",
  details: "Anda bergabung sebagai {{email}} dengan peran {{role}}.",
  project: "Anda bergabung dengan proyek “{{name}}” sebagai {{role}}.",
  accept: "Terima undangan",
  joined: "Anda telah bergabung.",
  open: "Buka",
  accepting: "Bergabung…",
  invalid: "Undangan ini tidak dapat digunakan",
  invalidHelp:
    "Undangan ini sudah kedaluwarsa, dicabut, atau sudah digunakan. Minta orang yang mengundang Anda untuk mengirimkannya lagi.",
  mismatch: "Undangan ini untuk {{email}}. Masuk dengan alamat email tersebut.",
  signedInAs: "Masuk sebagai {{email}}",
  noAccessTitle: "Anda belum bergabung dengan organisasi",
  noAccessHelp:
    "ProjectFlare hanya dengan undangan. Minta admin organisasi untuk mengundang alamat email ini, lalu buka halaman ini lagi untuk bergabung.",
  reload: "Muat ulang",
  setupTitle: "Siapkan Cloudflare Access",
  setupHelp:
    "Deployment selesai. ProjectFlare berjalan di belakang Cloudflare Access, yang memberi tahu siapa yang masuk. Sampai disiapkan, tidak ada yang dapat masuk.",
  setupAccessApp:
    "Di dasbor Cloudflare, buka Zero Trust → Access → Applications, tambahkan aplikasi self-hosted untuk {{host}}, dan beri kebijakan yang mengizinkan tim Anda (misalnya domain email Anda).",
  setupVariables:
    "Di Workers & Pages → Worker ini → Settings → Variables and Secrets, tambahkan ACCESS_TEAM_DOMAIN (mis. acme.cloudflareaccess.com) dan ACCESS_AUD (Application Audience (AUD) Tag milik aplikasi).",
  setupSignIn: "Muat ulang halaman ini dan masuk. Orang pertama yang masuk menjadi pemilik organisasi.",
  setupGuide: "Buka panduan penyiapan",
} satisfies LocaleTranslation<typeof joinJa, "id">;
