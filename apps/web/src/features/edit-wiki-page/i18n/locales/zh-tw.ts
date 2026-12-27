import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "範本",
  blank: "空白",
  minutes: {
    name: "會議記錄",
    title: "會議記錄 {{date}}",
    body: "## 時間與與會者\n\n- 時間：{{date}}\n- 與會者：\n\n## 議程\n\n1. \n\n## 決議事項\n\n- \n\n## 待辦事項\n\n- [ ] 負責人： 期限：\n\n## 備註\n\n",
  },
  adr: {
    name: "ADR（架構決策記錄）",
    title: "ADR：",
    body: "## 狀態\n\n提議中（{{date}}）\n\n## 背景\n\n問題是什麼，為什麼現在需要做出決定。\n\n## 決定\n\n決定要做什麼。\n\n## 考慮過的方案\n\n- 方案 A：\n- 方案 B：\n\n## 影響\n\n此決定帶來的好處、壞處，以及日後重新檢討的條件。\n",
  },
  procedure: {
    name: "作業程序書",
    title: "程序：",
    body: "## 目的\n\n透過此程序可以完成什麼。\n\n## 適用對象與前提\n\n- 適用對象：\n- 所需權限與工具：\n\n## 步驟\n\n1. \n2. \n3. \n\n## 確認\n\n如何確認已完成。\n\n## 遇到問題時\n\n- \n",
  },
  retrospective: {
    name: "回顧",
    title: "回顧 {{date}}",
    body: "## 回顧期間\n\n\n## 做得好的地方\n\n- \n\n## 做得不好的地方\n\n- \n\n## 下次要嘗試的事\n\n- [ ] \n",
  },
  spec: {
    name: "規格書",
    title: "規格：",
    body: "## 概要\n\n用一句話說明要做什麼。\n\n## 背景與目標\n\n\n## 需求\n\n- \n\n## 不在範圍內\n\n- \n\n## 畫面與 API\n\n\n## 驗收標準\n\n- [ ] \n\n## 待決事項\n\n- \n",
  },
  incident: {
    name: "事故報告",
    title: "事故 {{date}}：",
    body: "## 概要\n\n發生了什麼事，對誰造成了什麼影響。\n\n## 時間軸\n\n- {{date}} hh:mm 發生\n- hh:mm 偵測\n- hh:mm 復原\n\n## 原因\n\n\n## 處理\n\n\n## 防止再發\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "zh-TW">;
