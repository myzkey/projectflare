import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "Templat",
  blank: "Kosong",
  minutes: {
    name: "Notulen rapat",
    title: "Notulen rapat {{date}}",
    body: "## Waktu dan peserta\n\n- Tanggal: {{date}}\n- Peserta:\n\n## Agenda\n\n1. \n\n## Keputusan\n\n- \n\n## Tindak lanjut\n\n- [ ] Penanggung jawab: Tenggat:\n\n## Catatan\n\n",
  },
  adr: {
    name: "ADR (catatan keputusan)",
    title: "Keputusan (ADR): ",
    body: "## Status\n\nDiusulkan ({{date}})\n\n## Konteks\n\nApa masalahnya dan mengapa perlu diputuskan sekarang.\n\n## Keputusan\n\nApa yang akan kita lakukan.\n\n## Opsi yang dipertimbangkan\n\n- Opsi A:\n- Opsi B:\n\n## Dampak\n\nApa yang menjadi lebih baik, apa yang menjadi lebih buruk, dan kapan meninjaunya kembali.\n",
  },
  procedure: {
    name: "Prosedur",
    title: "Cara: ",
    body: "## Tujuan\n\nApa yang dicapai prosedur ini.\n\n## Untuk siapa dan apa yang diperlukan\n\n- Untuk:\n- Akses dan alat:\n\n## Langkah\n\n1. \n2. \n3. \n\n## Pemeriksaan\n\nCara mengetahui bahwa ini berhasil.\n\n## Jika ada masalah\n\n- \n",
  },
  retrospective: {
    name: "Retrospektif",
    title: "Retrospektif {{date}}",
    body: "## Periode\n\n\n## Yang berjalan baik\n\n- \n\n## Yang tidak berjalan baik\n\n- \n\n## Yang akan dicoba berikutnya\n\n- [ ] \n",
  },
  spec: {
    name: "Spesifikasi",
    title: "Spesifikasi: ",
    body: "## Ringkasan\n\nApa yang kita bangun, dalam satu kalimat.\n\n## Latar belakang dan tujuan\n\n\n## Kebutuhan\n\n- \n\n## Di luar cakupan\n\n- \n\n## Layar dan API\n\n\n## Kriteria penerimaan\n\n- [ ] \n\n## Pertanyaan terbuka\n\n- \n",
  },
  incident: {
    name: "Laporan insiden",
    title: "Insiden {{date}}: ",
    body: "## Ringkasan\n\nApa yang terjadi dan siapa yang terdampak.\n\n## Kronologi\n\n- {{date}} hh:mm terjadi\n- hh:mm terdeteksi\n- hh:mm pulih\n\n## Penyebab\n\n\n## Penanganan\n\n\n## Pencegahan\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "id">;
