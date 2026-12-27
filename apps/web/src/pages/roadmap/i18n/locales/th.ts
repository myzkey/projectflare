import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "โรดแมป",
  expandAll: "ขยายทั้งหมด",
  collapseAll: "ยุบทั้งหมด",
  projectCount: "{{count}} โปรเจกต์",
  noProjects: "ไม่มีโปรเจกต์ที่จะแสดง",
  truncated: "งานบางส่วนไม่ได้แสดงเนื่องจากมีจำนวนมากเกินไป",
  unscheduled: "ไม่มีช่วงเวลา",
  archivedCount: "เก็บถาวร {{count}} รายการ",
  columns: {
    project: "โปรเจกต์",
    state: "สถานะ",
    progress: "ความคืบหน้า",
  },
  state: {
    done: "เสร็จแล้ว",
    late: "ล่าช้า",
    atRisk: "มีความเสี่ยง",
    notStarted: "ยังไม่เริ่ม",
    onTrack: "เป็นไปตามแผน",
  },
  legend: {
    label: "คำอธิบายสัญลักษณ์",
    progress: "ความคืบหน้า",
    milestone: "ไมล์สโตน",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "th">;
