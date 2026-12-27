import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "โรดแมป",
  roadmapDescription: "ช่วงเวลาและไมล์สโตนของ {{count}} โปรเจกต์",
  all: "ทุกโปรเจกต์",
  open: "ยังไม่เสร็จ {{count}}",
  behind: "ล่าช้า",
  onTrack: "เป็นไปตามแผน",
  arrange: "จัดลำดับ",
  doneArranging: "เสร็จสิ้น",
  moveUp: "ย้ายขึ้น",
  moveDown: "ย้ายลง",
  resetOrder: "กลับไปใช้ลำดับเริ่มต้น",
  empty: "ยังไม่มีโปรเจกต์",
} satisfies LocaleTranslation<typeof projectsPageJa, "th">;
