import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "อ่านเพิ่มเติม",
  collapse: "แสดงน้อยลง",
  write: "เขียนความคิดเห็น",
  send: "ส่งความคิดเห็น",
  editComment: "แก้ไขความคิดเห็น",
  edited: "แก้ไขแล้ว",
  reactions: "รีแอคชัน",
  addReaction: "เพิ่มรีแอคชัน",
  searchEmoji: "ค้นหาอีโมจิ",
  emojiLoading: "กำลังโหลดอีโมจิ…",
  noEmojiFound: "ไม่พบอีโมจิ",
  emojiSearchFailed: "โหลดอีโมจิไม่สำเร็จ",
  reactedBy: "{{names}} แสดงความรู้สึกด้วย {{emoji}}",
  you: "คุณ",
  reaction: {
    "+1": "ถูกใจ",
    "-1": "ไม่ถูกใจ",
    laugh: "หัวเราะ",
    hooray: "เย้",
    confused: "สับสน",
    heart: "หัวใจ",
    rocket: "จรวด",
    eyes: "ดวงตา",
  },
} satisfies LocaleTranslation<typeof commentJa, "th">;
