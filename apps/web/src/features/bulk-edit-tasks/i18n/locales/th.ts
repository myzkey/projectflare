import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: 'เลือก "{{title}}"',
  selectAll: "เลือกงานทั้งหมดที่แสดง",
  bar: "เปลี่ยนงานที่เลือก",
  selected: "เลือกแล้ว {{count}} รายการ",
  clear: "ล้างการเลือก",
  status: "สถานะ",
  priority: "ความสำคัญ",
  assignee: "ผู้รับผิดชอบ",
  due: "วันครบกำหนด",
  choose: "เปลี่ยน…",
  updated: "อัปเดตงาน {{count}} งานแล้ว",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "th">;
