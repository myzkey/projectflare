export const filterTasksJa = {
  status: "状態",
  assignee: "担当",
  assigneeAll: "全員",
  assigneeMe: "自分",
  assigneeNone: "未割り当て",
  sort: "並び順",
  sorts: {
    default: "標準",
    due: "期限日",
    priority: "優先度",
    title: "件名",
  },
  group: "グループ",
  groupings: {
    status: "状態",
    milestone: "マイルストーン",
    category: "カテゴリ",
    assignee: "担当者",
    none: "なし",
  },
  withCount: "{{label}}（{{count}}）",
} as const;
