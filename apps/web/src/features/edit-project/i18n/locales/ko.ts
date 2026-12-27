import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "프로젝트 설정",
  general: "기본 정보",
  help: "설명과 기간은 개요의 “이 프로젝트에 대해”에 표시됩니다.",
  icon: "아이콘",
  color: "색상",
  none: "없음",
  colors: {
    blue: "파랑",
    teal: "청록",
    violet: "보라",
    amber: "노랑",
    rose: "분홍",
    green: "초록",
  },
  otherIcon: "다른 이모지",
  otherIconHelp: "목록에 없는 이모지를 하나 입력할 수 있습니다.",
  iconRule: "아이콘에는 이모지를 하나만 지정하세요.",
  key: "키",
  keyHelp: "작업 ID의 앞부분입니다({{example}}). 영문자로 시작하는 2~6자의 영숫자이며 조직 안에서 중복될 수 없습니다.",
  keyChangeWarning:
    "키를 바꾸면 이 프로젝트의 모든 작업 ID가 {{key}}-1처럼 바뀝니다. 예전 ID로 적어 둔 링크나 메모로는 더 이상 찾을 수 없습니다.",
  keyRule: "영문자로 시작하는 2~6자의 영숫자로 입력하세요.",
  keyTaken: "다른 프로젝트가 이 키를 쓰고 있습니다.",
  failed: "저장하지 못했습니다: {{message}}",
  periodRule: "종료일은 시작일과 같거나 이후여야 합니다.",
  saved: "프로젝트를 업데이트했습니다.",
  adminsOnly: "프로젝트는 해당 프로젝트의 관리자만 편집할 수 있습니다.",
} satisfies LocaleTranslation<typeof editProjectJa, "ko">;
