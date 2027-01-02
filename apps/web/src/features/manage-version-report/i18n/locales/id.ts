import type { LocaleTranslation } from "@/shared/i18n";
import type { manageVersionReportJa } from "../ja";

export default {
  title: "Laporan versi",
  help: "Opsional. Memberi tahu pengelola ProjectFlare versi yang dijalankan instalasi ini, untuk merencanakan dukungan dan perbaikan keamanan. Tidak ada yang dikirim sampai seorang admin mengaktifkannya. Pengaturan ini terpisah dari pemeriksaan pembaruan.",
  notAvailable: "Hanya pemilik dan admin organisasi yang disiapkan pertama yang dapat melihat pengaturan ini.",
  managed:
    "Penyedia Anda mengelola instalasi ini dan sudah mengetahui versinya. Tidak ada laporan versi yang dikirim dari sini.",
  loadFailed: "Pengaturan laporan versi tidak dapat dimuat. Muat ulang halaman untuk mencoba lagi.",
  switchLabel: "Kirim laporan versi",
  stateOn: "Aktif. Laporan dikirim kira-kira sekali sehari.",
  stateBlocked: "Aktif, tetapi saat ini tidak ada yang dikirim.",
  stateOff: "Nonaktif. Tidak ada yang dikirim.",
  stateUnchosen: "Belum ada yang memilih, jadi laporan nonaktif. Tidak ada yang dikirim.",
  blocked: {
    forcedOff:
      "Instalasi ini memaksa laporan nonaktif dengan variabel VERSION_REPORT. Tidak ada yang dikirim, dan laporan tidak dapat diaktifkan di sini.",
    noDestination:
      "Tujuan belum dikonfigurasi (variabel VERSION_REPORT_URL), jadi tidak ada yang dapat dikirim. Laporan baru dapat diaktifkan setelah tujuan ditetapkan.",
    invalidDestination:
      "Tujuan di VERSION_REPORT_URL bukan alamat https biasa, jadi tidak ada yang dikirim dan laporan tidak dapat diaktifkan.",
    build:
      "Deployment ini tidak memiliki ID build resmi (12 karakter heksadesimal), jadi tidak ada yang dikirim dan laporan tidak dapat diaktifkan. Lakukan deployment dengan skrip deployment resmi.",
    unreportable:
      "Kolom {{field}} pada deployment ini tidak berbentuk yang dapat dibawa laporan, jadi tidak ada yang dikirim dan laporan tidak dapat diaktifkan.",
  },
  whatLabel: "Yang dikirim",
  whatValue:
    "Hanya enam kolom yang ditampilkan di bawah. Tanpa nama, alamat email, URL, jumlah, atau isi tugas dan wiki.",
  destinationLabel: "Tujuan",
  destinationNone: "Belum dikonfigurasi",
  frequencyLabel: "Seberapa sering",
  frequencyValue: "Kira-kira sekali setiap 24 jam",
  retentionLabel: "Berapa lama disimpan",
  retentionValue:
    "Dihapus 60 hari setelah laporan terakhir. Basis data penerima masih dapat memulihkan catatan yang dihapus hingga 30 hari berikutnya.",
  stopLabel: "Cara menghentikan",
  stopValue:
    "Nonaktifkan di sini kapan saja: sejak saat itu tidak ada yang dikirim. Mengatur variabel VERSION_REPORT menjadi off juga menghentikannya.",
  payloadLabel: "Yang dikirim instalasi ini",
  idPlaceholder: "ID acak, dibuat saat Anda mengaktifkannya",
  idLabel: "ID instans",
  idHelp:
    "ID acak yang tidak dibuat dari informasi apa pun tentang Anda, organisasi Anda, atau server Anda. ID ini tetap sama saat Anda menonaktifkan lalu mengaktifkan laporan lagi.",
  newId: "Buat ID baru",
  newIdDone: "ID baru telah dibuat.",
  lastLabel: "Percobaan terakhir",
  nextLabel: "Laporan berikutnya",
  result: {
    sent: "Diterima",
    rejected: "Ditolak oleh penerima",
    redirected: "Tidak dikirim: tujuan menjawab dengan pengalihan",
    rateLimited: "Penerima meminta menunggu",
    unavailable: "Penerima tidak tersedia",
    unreachable: "Penerima tidak dapat dihubungi",
  },
  turnedOn: "Laporan versi aktif.",
  turnedOff: "Laporan versi nonaktif. Tidak ada lagi yang dikirim.",
  saveFailed: "Tidak dapat menyimpan. Coba lagi.",
  details: "Selengkapnya di dokumentasi",
  onboardingTitle: "Bagikan versi yang berjalan?",
  onboardingHelp:
    "ProjectFlare dapat memberi tahu pengelolanya versi yang dijalankan instalasi ini. Ini opsional dan tetap nonaktif selama Anda tidak memilih untuk mengirim. Anda dapat mengubahnya kapan saja di Pengaturan → Sistem.",
  choiceLabel: "Laporan versi",
  choiceSend: "Kirim laporan versi",
  choiceKeepOff: "Jangan kirim",
} satisfies LocaleTranslation<typeof manageVersionReportJa, "id">;
