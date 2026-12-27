import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "個人資料",
  name: "顯示名稱",
  nameHint: "顯示在任務負責人、留言和成員清單中的名稱。",
  email: "電子郵件",
  emailHint: "你透過 Cloudflare Access 登入時使用的電子郵件地址，無法在此變更。",
  saved: "已儲存個人資料。",
  invalidName: "請輸入 1 到 80 個字元的顯示名稱。",
} satisfies LocaleTranslation<typeof editProfileJa, "zh-TW">;
