import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "Pengaturan proyek",
  general: "Detail",
  help: "Deskripsi dan periode ditampilkan di Tentang proyek ini pada ringkasan.",
  icon: "Ikon",
  color: "Warna",
  none: "Tidak ada",
  colors: {
    blue: "Biru",
    teal: "Hijau kebiruan",
    violet: "Ungu",
    amber: "Kuning",
    rose: "Merah muda",
    green: "Hijau",
  },
  otherIcon: "Emoji lain",
  otherIconHelp: "Ketik atau tempel satu emoji yang tidak ada di daftar.",
  iconRule: "Pilih satu emoji saja untuk ikon.",
  key: "Kunci",
  keyHelp: "Awalan ID tugasnya ({{example}}): 2–6 huruf atau angka, diawali huruf, unik di organisasi.",
  keyChangeWarning:
    "Kunci baru mengubah ID setiap tugas di proyek ini menjadi {{key}}-1 dan seterusnya. Tautan dan catatan dengan ID lama tidak akan menemukannya lagi.",
  keyRule: "Gunakan 2–6 huruf atau angka, diawali huruf.",
  keyTaken: "Kunci ini dipakai proyek lain.",
  failed: "Tidak dapat menyimpan: {{message}}",
  periodRule: "Tanggal selesai harus sama dengan atau setelah tanggal mulai.",
  saved: "Proyek diperbarui.",
  adminsOnly: "Hanya admin proyek yang dapat menyuntingnya.",
} satisfies LocaleTranslation<typeof editProjectJa, "id">;
