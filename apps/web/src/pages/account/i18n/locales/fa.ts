import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "ترک",
  leaveConfirm: "{{name}} را ترک می‌کنید؟ تا وقتی کسی دوباره شما را دعوت نکند، نمی‌توانید پروژه‌های آن را باز کنید.",
  leaveLastOwner: "شما تنها مالک این سازمان هستید. ابتدا شخص دیگری را مالک کنید.",
} satisfies LocaleTranslation<typeof accountJa, "fa">;
