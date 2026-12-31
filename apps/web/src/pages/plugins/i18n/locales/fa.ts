import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "کاتالوگ افزونه‌ها",
  availableCount: "{{count}} در دسترس",
  installedPlugins: "افزونه‌های نصب‌شده",
  enabledCount: "{{count}} فعال",
  installed: "نصب‌شده",
  notInstalled: "نصب‌نشده",
  install: "نصب",
  enable: "فعال کردن",
  disable: "غیرفعال کردن",
  enabled: "فعال",
  disabled: "غیرفعال",
  runStatus: "وضعیت اجرا",
  routeResult: "نتیجهٔ مسیر",
  noRouteResult: "یک مسیر افزونه را اجرا کنید تا پاسخ را بررسی کنید.",
  capabilities: "قابلیت‌ها",
  hookCount: "{{count}} قلاب",
  hookCount_one: "{{count}} قلاب",
  routeCount: "{{count}} مسیر",
  routeCount_one: "{{count}} مسیر",
  storageCount: "{{count}} فضای ذخیره",
  storageCount_one: "{{count}} فضای ذخیره",
  noneInstalled: "افزونه‌هایی که نصب می‌کنید اینجا نشان داده می‌شوند.",
  adminsOnly: "فقط مالکان و مدیران سازمان می‌توانند افزونه‌ها را نصب یا روشن و خاموش کنند.",
} satisfies LocaleTranslation<typeof pluginsJa, "fa">;
