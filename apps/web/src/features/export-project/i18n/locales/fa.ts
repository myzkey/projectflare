import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "خروجی گرفتن",
  description:
    "داده‌های این پروژه را به‌صورت ZIP دانلود کنید: وظیفه‌ها (CSV و JSON)، دیدگاه‌ها، تاریخچه، ویکی (Markdown)، اعضا و تنظیمات.",
  withFiles: "شامل پیوست‌ها",
  download: "دانلود ZIP",
  working: "در حال خروجی گرفتن…",
  progress: "{{kind}} {{done}} / {{total}}",
  done: "{{name}} دانلود شد",
  failed: "خروجی گرفتن از پروژه ممکن نشد",
} satisfies LocaleTranslation<typeof exportProjectJa, "fa">;
