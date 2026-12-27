import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "相依關係",
  count: "{{count}} 個相依關係",
  hint: "第一個任務完成後，第二個任務才開始。",
  empty: "尚無相依關係。",
  submit: "連結任務",
  predecessor: "先完成的任務",
  successor: "之後開始的任務",
  sameTask: "請選擇兩個不同的任務。",
} satisfies LocaleTranslation<typeof linkTasksJa, "zh-TW">;
