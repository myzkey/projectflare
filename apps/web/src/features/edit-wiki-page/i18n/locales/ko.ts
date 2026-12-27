import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "템플릿",
  blank: "빈 페이지",
  minutes: {
    name: "회의록",
    title: "회의록 {{date}}",
    body: "## 일시·참석자\n\n- 일시: {{date}}\n- 참석자:\n\n## 안건\n\n1. \n\n## 결정 사항\n\n- \n\n## 액션 아이템\n\n- [ ] 담당: 기한:\n\n## 메모\n\n",
  },
  adr: {
    name: "ADR(설계 결정 기록)",
    title: "ADR(설계 결정): ",
    body: "## 상태\n\n제안됨({{date}})\n\n## 배경\n\n무엇이 문제이고 왜 지금 결정해야 하는지.\n\n## 결정\n\n무엇을 하기로 했는지.\n\n## 검토한 선택지\n\n- 안 A:\n- 안 B:\n\n## 영향\n\n이 결정으로 좋아지는 점, 나빠지는 점, 나중에 다시 검토할 조건.\n",
  },
  procedure: {
    name: "업무 절차서",
    title: "절차: ",
    body: "## 목적\n\n이 절차로 무엇을 할 수 있는지.\n\n## 대상·전제\n\n- 대상자:\n- 필요한 권한·도구:\n\n## 절차\n\n1. \n2. \n3. \n\n## 확인\n\n끝났는지 어떻게 확인하는지.\n\n## 잘 안 될 때\n\n- \n",
  },
  retrospective: {
    name: "회고",
    title: "회고 {{date}}",
    body: "## 대상 기간\n\n\n## 잘된 점\n\n- \n\n## 잘 안된 점\n\n- \n\n## 다음에 시도할 것\n\n- [ ] \n",
  },
  spec: {
    name: "사양서",
    title: "사양: ",
    body: "## 개요\n\n무엇을 만드는지 한마디로.\n\n## 배경·목적\n\n\n## 요구 사항\n\n- \n\n## 범위 밖\n\n- \n\n## 화면·API\n\n\n## 인수 기준\n\n- [ ] \n\n## 미결 사항\n\n- \n",
  },
  incident: {
    name: "장애 보고서",
    title: "장애 {{date}}: ",
    body: "## 개요\n\n무슨 일이 일어났고 누구에게 어떤 영향이 있었는지.\n\n## 타임라인\n\n- {{date}} hh:mm 발생\n- hh:mm 감지\n- hh:mm 복구\n\n## 원인\n\n\n## 대응\n\n\n## 재발 방지\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "ko">;
