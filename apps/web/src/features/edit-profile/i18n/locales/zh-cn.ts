import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "个人资料",
  name: "显示名称",
  nameHint: "显示在任务负责人、评论和成员列表中的名称。",
  email: "邮箱",
  emailHint: "你通过 Cloudflare Access 登录时使用的邮箱地址，无法在此更改。",
  saved: "已保存个人资料。",
  invalidName: "请输入 1 到 80 个字符的显示名称。",
} satisfies LocaleTranslation<typeof editProfileJa, "zh-CN">;
