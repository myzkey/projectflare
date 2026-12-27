import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "Halaman",
  pageCount: "{{count}} halaman",
  revisionCount: "{{count}} revisi",
  pageTitle: "Judul halaman",
  markdownBody: "Isi Markdown",
  savePage: "Simpan halaman",
  revisions: "Revisi",
  history: "Riwayat",
} satisfies LocaleTranslation<typeof wikiJa, "id">;
