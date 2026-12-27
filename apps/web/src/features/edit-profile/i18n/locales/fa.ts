import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "نمایه",
  name: "نام نمایشی",
  nameHint: "روی وظیفه‌هایی که مسئول آن‌ها هستید، دیدگاه‌هایتان و فهرست‌های اعضا نشان داده می‌شود.",
  email: "ایمیل",
  emailHint: "ایمیلی که با آن از طریق Cloudflare Access وارد شده‌اید. اینجا قابل تغییر نیست.",
  saved: "نمایه ذخیره شد.",
  invalidName: "نام نمایشی‌ای بین 1 تا 80 نویسه وارد کنید.",
} satisfies LocaleTranslation<typeof editProfileJa, "fa">;
