import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "สมาชิกโปรเจกต์",
  help: "เจ้าของและผู้ดูแลขององค์กรเป็นผู้ดูแลของทุกโปรเจกต์",
  workspaceAdmin: "{{role}}ขององค์กร",
  add: "เพิ่มสมาชิก",
  notInOrganization: "ผู้ที่ยังไม่ได้อยู่ในองค์กรจะเพิ่มได้หลังจากได้รับเชิญเข้าองค์กร",
  askAdmin: "หากต้องการเพิ่มคนที่ยังไม่ได้อยู่ในองค์กร ให้ขอผู้ดูแลองค์กรเชิญคนนั้น",
  inviteToOrganization: "เชิญเข้าองค์กร",
  person: "ผู้ที่จะเพิ่ม",
  addButton: "เพิ่ม",
  noOneToAdd: "ทุกคนในองค์กรอยู่ในโปรเจกต์นี้แล้ว",
  added: "เพิ่ม {{name}} แล้ว",
  removeConfirm: "นำ {{name}} ออกจากโปรเจกต์นี้ไหม?",
  removeHint: "นำ {{name}} ออกจากโปรเจกต์นี้ (ยังอยู่ในองค์กร)",
  removed: "นำ {{name}} ออกจากโปรเจกต์แล้ว",
  roles: "สิ่งที่แต่ละบทบาททำได้",
} satisfies LocaleTranslation<typeof projectMembersJa, "th">;
