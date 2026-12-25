/** Built-in page templates: a title (with {{date}}) and a Markdown body to start from. */
export const wikiTemplatesJa = {
  label: "テンプレート",
  blank: "空白",
  minutes: {
    name: "議事録",
    title: "議事録 {{date}}",
    body: "## 日時・参加者\n\n- 日時: {{date}}\n- 参加者:\n\n## 議題\n\n1. \n\n## 決定事項\n\n- \n\n## アクション\n\n- [ ] 担当: 期限:\n\n## メモ\n\n",
  },
  adr: {
    name: "ADR（設計判断の記録）",
    title: "ADR: ",
    body: "## ステータス\n\n提案中（{{date}}）\n\n## 背景\n\n何が問題で、なぜ今決める必要があるか。\n\n## 決定\n\n何をすることにしたか。\n\n## 検討した選択肢\n\n- 案A:\n- 案B:\n\n## 影響\n\nこの決定で良くなること、悪くなること、あとで見直す条件。\n",
  },
  procedure: {
    name: "業務手順書",
    title: "手順: ",
    body: "## 目的\n\nこの手順で何ができるか。\n\n## 対象・前提\n\n- 対象者:\n- 必要な権限・道具:\n\n## 手順\n\n1. \n2. \n3. \n\n## 確認\n\n終わったことをどう確かめるか。\n\n## うまくいかないとき\n\n- \n",
  },
  retrospective: {
    name: "振り返り",
    title: "振り返り {{date}}",
    body: "## 対象期間\n\n\n## うまくいったこと\n\n- \n\n## うまくいかなかったこと\n\n- \n\n## 次に試すこと\n\n- [ ] \n",
  },
  spec: {
    name: "仕様書",
    title: "仕様: ",
    body: "## 概要\n\n何を作るか、ひとことで。\n\n## 背景・目的\n\n\n## 要件\n\n- \n\n## 対象外\n\n- \n\n## 画面・API\n\n\n## 受け入れ基準\n\n- [ ] \n\n## 未決事項\n\n- \n",
  },
  incident: {
    name: "インシデント報告書",
    title: "インシデント {{date}}: ",
    body: "## 概要\n\n何が起き、誰にどんな影響があったか。\n\n## 時系列\n\n- {{date}} hh:mm 発生\n- hh:mm 検知\n- hh:mm 復旧\n\n## 原因\n\n\n## 対応\n\n\n## 再発防止\n\n- [ ] \n",
  },
} as const;
