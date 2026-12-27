# 未参照の翻訳キー整理（2026-12-27）

対象: main `8e206ce` で解析された19名前空間・46基本キー。全17言語の複数形を含めて892エントリーを、323リソースファイルから削除した。54名前空間はすべて維持した。`pseudo` は英語リソースから生成するため、同じ削除が反映される。

## 確認方法

TypeScriptによる利用解析に加え、現在の見出し、メニュー、統合タイムライン、設定画面、ヘルパー経由の利用をソースで照合した。特に `nav.${view}` はnavigationViewsの型に、`source.${first.source}` はUI由来を除外する分岐に絞られる。削除対象の辞書を直接読む製品コードも見つからなかった。

変更前後の辞書を構文解析して、削除対象892エントリーだけがなくなり、残したすべてのキーと文字列が一致することを検証した。翻訳の自然さを新たに採点する作業ではなく、使用しなくなったリソースの整理である。

## 削除判断

| 名前空間          | 基本キー                                                                                                                                               | 削除エントリー数 | 現在の利用経路との照合                                                                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| account           | `title`                                                                                                                                                | 17               | ページ見出しは layout.account を使用。個人設定の表示・言語フィールドは維持。 [参照元](../../apps/web/src/widgets/app-layout/ui/app-layout.tsx)                                                                |
| attachment        | `upload`                                                                                                                                               | 17               | 添付ボタンは attach、入力ラベルは mediaFile を使用。旧uploadラベルの呼び出し元なし。 [参照元](../../apps/web/src/features/add-comment/ui/comment-form.tsx)                                                    |
| comment           | `count`, `empty`, `showMore`, `title`                                                                                                                  | 90               | 旧コメント一覧の見出し・件数・空状態・追加読込。現在は統合タイムラインのactivity/activityEmpty/showOlderを使用。 [参照元](../../apps/web/src/widgets/task-detail/ui/task-timeline.tsx)                        |
| common            | `closeMenu`, `language`, `menu`, `viewAll`                                                                                                             | 68               | メニューとプロジェクト切替はlayout側の目的別ラベル、閉じる操作はdismissを使用。言語項目はaccount側を使用。 [参照元](../../apps/web/src/widgets/app-layout/ui/phone-sheets.tsx)                                |
| editProject       | `adminsOnly`                                                                                                                                           | 17               | 現在は権限で設定タブを制限し、編集できない人はメンバータブを表示。旧権限説明ラベルは使わない。 [参照元](../../apps/web/src/pages/project-settings/ui/project-settings-page.tsx)                               |
| filterTasks       | `search`                                                                                                                                               | 17               | 検索ラベルは呼び出し側のtaskページからsearchLabel/searchPlaceholderで渡す。 [参照元](../../apps/web/src/pages/tasks/ui/task-collection.tsx)                                                                   |
| importTasks       | `result`                                                                                                                                               | 17               | 結果一覧はcountsとresults.*を使用。単独のresult見出しは表示しない。 [参照元](../../apps/web/src/features/import-tasks/ui/import-tasks-panel.tsx)                                                              |
| inbox             | `title`                                                                                                                                                | 17               | ページ見出しはlayout.nav.inboxを使用。通知本文・未読操作のラベルは維持。 [参照元](../../apps/web/src/widgets/app-layout/ui/app-layout.tsx)                                                                    |
| layout            | `nav.integrations`, `nav.members`, `nav.plugins`, `noMatchingProjects`, `searchProjects`, `selectProject`                                              | 102              | 設定のmembers/integrations/pluginsは共通のprojectSettingsへ統合済み。動的navキーの型に含まれない。現在の切替シートはswitchProjectとnav.projectsを使用。 [参照元](../../apps/web/src/shared/routing/routes.ts) |
| manageAutomations | `actions`, `unassigned`                                                                                                                                | 34               | アクションの見出しはthenLabel、未割当選択肢はmember側のAssigneeOptionsを使用。 [参照元](../../apps/web/src/features/manage-automations/ui/automation-dialog.tsx)                                              |
| member            | `email`, `noName`, `workspaceRoleHelp.admin`, `workspaceRoleHelp.member`, `workspaceRoleHelp.owner`                                                    | 85               | workspaceRoleHelpの表示元なし。現在のロール説明はprojectRoleHelp。メール入力はinviteMember側、表示名なしはemailを表示。 [参照元](../../apps/web/src/pages/project-settings/ui/project-settings-page.tsx)      |
| myTasks           | `title`                                                                                                                                                | 17               | ページ見出しはlayout.nav.myTasksを使用。件数・絞り込み等は維持。 [参照元](../../apps/web/src/widgets/app-layout/ui/app-layout.tsx)                                                                            |
| onboarding        | `invite`                                                                                                                                               | 17               | 招待操作は共有InviteButtonを使い、その機能内のラベルを表示。 [参照元](../../apps/web/src/widgets/getting-started/ui/getting-started-panel.tsx)                                                                |
| projectReport     | `title`                                                                                                                                                | 17               | ページのナビゲーション見出しはlayout.nav.reportを使用。レポート本文・Markdownのheading等は維持。 [参照元](../../apps/web/src/widgets/app-layout/ui/app-layout.tsx)                                            |
| task              | `count`                                                                                                                                                | 39               | 現在の画面の件数はmyTasks/filterTasks等を使用。ゼロ・単数形テストを利用中のmyTasks.countへ移行。 [参照元](../../apps/web/src/pages/my-tasks/ui/my-tasks-page.tsx)                                             |
| taskBoard         | `columns`                                                                                                                                              | 17               | 旧columns見出しの参照なし。ボード列は各ステータス名とTaskBoard内の現在の操作ラベルを使用。 [参照元](../../apps/web/src/widgets/task-board/ui/task-board.tsx)                                                  |
| taskDetail        | `changedTo`, `createdTask`, `dependencies`, `editDependencies`, `history`, `historyEmpty`, `noDependencies`, `noSubtasks`, `source.ui`, `subtasksDone` | 170              | 旧履歴ラベルは統合タイムラインへ移行。子タスクはsubtasksProgress、依存関係はwaitsFor/blocksを使用。source.uiは分岐で明示的に非表示。 [参照元](../../apps/web/src/widgets/task-detail/ui/task-timeline.tsx)    |
| taskStatuses      | `count`, `position`                                                                                                                                    | 56               | 現在の設定は件数・並び順の見出しを表示しない。ドラッグ・上下移動ラベルは維持。 [参照元](../../apps/web/src/features/manage-task-statuses/ui/status-settings-dialog.tsx)                                       |
| wiki              | `pageCount`, `revisionCount`                                                                                                                           | 78               | 現在の一覧と履歴は既存の見出し・数値・版番号を組み合わせる。旧pageCount/revisionCountラベルの参照なし。 [参照元](../../apps/web/src/pages/wiki/ui/revision-history-dialog.tsx)                                |

## 維持した検証と運用

- 基本キーは1,475から1,429へ。利用解析は1,429参照あり、未参照0、判定不能0。
- `usage-baseline.json` の46件を除去し、許可一覧を空にした。新しい未参照キーを受け入れる動作や自動削除機能は追加していない。
- ポルトガル語のゼロ・単数形テストは、未使用だった `task.count` から実際に使われる `myTasks.count` に変更した。同じ `0 tarefas` / `1 tarefa` の期待値を維持した。
- 通知のeventヘルパー、エラーメッセージ変換、繰り返しルール、所要日数等の動的な使用中キーは維持した。
- テスト用に存在を残す辞書や、検出範囲を狭める例外は追加していない。

## 検証結果

- `pnpm i18n:validate --strict`: 全17言語・54名前空間・1,429基本キー、エラー0・要確認警告0。
- 翻訳関連4テストファイル: 1,808件成功。
- `pnpm check`: 型検査、lint/format、Knip、翻訳構造・利用解析、153テストファイルが成功（4,749件成功・1件スキップ）。
- `pnpm build`: 成功。既存のチャンク容量とtaskページの静的・動的import重複の警告は残る。
- 全17言語×8画面、計136ケースの実ブラウザ確認が完了。各言語のリソースとページ見出し・本文の代表ラベルを照合し、アラビア語・ペルシャ語のRTLも検証した。完了した各ケースのコンソールerror/warnは0件。初回の連続実行ではローカルAPIの600リクエスト/60秒の制限に達したため、設定を変えずに間隔を空けて再実行した。
- ブラウザで読み込んだ `assets/index-DGnb0yE1.js` は今回のビルドと一致した。日本語の実幅500pxの表示で、プロジェクト切替シートと「すべての画面」の開閉も確認した。表示確認のみで、タスクや設定の保存は行っていない。

### ブラウザで確認した範囲

対象言語: `ar`, `de`, `en`, `es-419`, `es-ES`, `eu`, `fa`, `fr`, `id`, `ja`, `ko`, `nb`, `pl`, `pt-BR`, `th`, `zh-CN`, `zh-TW`。各言語で次の8画面を確認した。

- `/account`
- `/my-tasks`
- `/inbox`
- `/projects/mobile-app/tasks/MOB-5`
- `/projects/mobile-app/board`
- `/projects/mobile-app/wiki`
- `/projects/mobile-app/report`
- `/projects/mobile-app/settings?tab=statuses`

これは代表ラベル、ルートの表示、例外、文字方向の回帰確認であり、全文章のネイティブレビューや全データ状態の網羅ではない。非表示のオンボーディング・権限別状態等はソースと既存テストでも確認している。
