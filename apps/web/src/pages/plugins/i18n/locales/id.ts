import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "Katalog Plugin",
  availableCount: "{{count}} tersedia",
  installedPlugins: "Plugin Terpasang",
  enabledCount: "{{count}} aktif",
  installed: "Terpasang",
  notInstalled: "Belum terpasang",
  install: "Pasang",
  enable: "Aktifkan",
  disable: "Nonaktifkan",
  enabled: "Aktif",
  disabled: "Nonaktif",
  runStatus: "Status eksekusi",
  routeResult: "Hasil rute",
  noRouteResult: "Jalankan rute plugin untuk memeriksa responsnya.",
  capabilities: "Izin",
  hookCount: "{{count}} hook",
  routeCount: "{{count}} rute",
  storageCount: "{{count}} penyimpanan",
  noneInstalled: "Plugin yang Anda pasang muncul di sini.",
  adminsOnly: "Hanya pemilik dan admin organisasi yang dapat memasang plugin atau menyalakan dan mematikannya.",
} satisfies LocaleTranslation<typeof pluginsJa, "id">;
