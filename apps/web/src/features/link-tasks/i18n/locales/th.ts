import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "การพึ่งพา",
  count: "{{count}} การพึ่งพา",
  hint: "งานที่สองจะเริ่มหลังจากงานแรกเสร็จแล้ว",
  empty: "ยังไม่มีการพึ่งพา",
  submit: "เชื่อมงาน",
  predecessor: "ทำก่อน",
  successor: "แล้วจึงเริ่ม",
  sameTask: "เลือกงานสองงานที่ต่างกัน",
} satisfies LocaleTranslation<typeof linkTasksJa, "th">;
