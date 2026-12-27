import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "模板",
  blank: "空白",
  minutes: {
    name: "会议纪要",
    title: "会议纪要 {{date}}",
    body: "## 时间与参会人员\n\n- 时间：{{date}}\n- 参会人员：\n\n## 议题\n\n1. \n\n## 决定事项\n\n- \n\n## 待办事项\n\n- [ ] 负责人： 截止：\n\n## 备注\n\n",
  },
  adr: {
    name: "ADR（架构决策记录）",
    title: "ADR：",
    body: "## 状态\n\n提议中（{{date}}）\n\n## 背景\n\n问题是什么，为什么现在需要做出决定。\n\n## 决定\n\n决定做什么。\n\n## 考虑过的方案\n\n- 方案 A：\n- 方案 B：\n\n## 影响\n\n此决定带来的好处、坏处，以及日后重新审视的条件。\n",
  },
  procedure: {
    name: "操作手册",
    title: "操作步骤：",
    body: "## 目的\n\n通过此流程可以完成什么。\n\n## 适用对象与前提\n\n- 适用对象：\n- 所需权限与工具：\n\n## 步骤\n\n1. \n2. \n3. \n\n## 确认\n\n如何确认已完成。\n\n## 出现问题时\n\n- \n",
  },
  retrospective: {
    name: "回顾",
    title: "回顾 {{date}}",
    body: "## 回顾周期\n\n\n## 做得好的地方\n\n- \n\n## 做得不好的地方\n\n- \n\n## 下次要尝试的事\n\n- [ ] \n",
  },
  spec: {
    name: "规格说明书",
    title: "规格：",
    body: "## 概述\n\n用一句话说明要做什么。\n\n## 背景与目标\n\n\n## 需求\n\n- \n\n## 不在范围内\n\n- \n\n## 界面与 API\n\n\n## 验收标准\n\n- [ ] \n\n## 待定事项\n\n- \n",
  },
  incident: {
    name: "事故报告",
    title: "事故 {{date}}：",
    body: "## 概述\n\n发生了什么，对谁造成了什么影响。\n\n## 时间线\n\n- {{date}} hh:mm 发生\n- hh:mm 发现\n- hh:mm 恢复\n\n## 原因\n\n\n## 处理\n\n\n## 防止再次发生\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "zh-CN">;
