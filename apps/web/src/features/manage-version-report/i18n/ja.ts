export const manageVersionReportJa = {
  title: "バージョン情報の共有",
  help: "任意の機能です。このインストールが動かしているバージョンを ProjectFlare のメンテナーに伝え、サポートやセキュリティ修正の計画に役立てます。管理者がオンにするまでは送信されません。更新の確認とは別の設定です。",
  notAvailable: "この設定は、最初にセットアップした組織のオーナーと管理者だけが確認できます。",
  managed:
    "このインストールは提供元が運用しており、バージョンは提供元がすでに把握しています。ここからバージョン情報は送信されません。",
  loadFailed: "バージョン情報の共有設定を読み込めませんでした。ページを再読み込みしてください。",
  switchLabel: "バージョン情報を送信する",
  stateOn: "オンです。およそ 1 日に 1 回送信されます。",
  stateBlocked: "オンですが、現在は何も送信されません。",
  stateOff: "オフです。何も送信されません。",
  stateUnchosen: "まだ選択されていないため、オフです。何も送信されません。",
  blocked: {
    forcedOff:
      "このインストールでは環境変数 VERSION_REPORT により送信が強制的にオフになっています。何も送信されず、ここでオンにすることもできません。",
    noDestination:
      "送信先（環境変数 VERSION_REPORT_URL）が設定されていないため、何も送信できません。送信先が設定されるまでオンにできません。",
    invalidDestination:
      "VERSION_REPORT_URL の送信先が通常の https アドレスではないため、何も送信されません。オンにすることもできません。",
    build:
      "このデプロイには公式のビルド ID（16 進数 12 文字）がないため、何も送信されません。オンにすることもできません。公式のデプロイスクリプトでデプロイしてください。",
    unreportable:
      "このデプロイの {{field}} は送信できる形式ではないため、何も送信されません。オンにすることもできません。",
  },
  whatLabel: "送信する内容",
  whatValue: "下に表示する 6 項目だけです。名前、メールアドレス、URL、件数、タスクや Wiki の内容は含まれません。",
  destinationLabel: "送信先",
  destinationNone: "未設定",
  frequencyLabel: "頻度",
  frequencyValue: "およそ 24 時間に 1 回",
  retentionLabel: "保存期間",
  retentionValue:
    "最後の送信から 60 日で削除されます。受信側のデータベースでは、削除後も最大 30 日間は復元できる状態で残ります。",
  stopLabel: "停止方法",
  stopValue:
    "ここでいつでもオフにできます。オフにした時点から何も送信されません。環境変数 VERSION_REPORT を off にしても停止できます。",
  payloadLabel: "このインストールが送信する内容",
  idPlaceholder: "オンにしたときに作られるランダムな ID",
  idLabel: "インスタンス ID",
  idHelp:
    "ランダムな ID で、あなたや組織、サーバーの情報からは作られていません。オフにしてからもう一度オンにしても同じ ID のままです。",
  newId: "ID を作り直す",
  newIdDone: "新しい ID を作成しました。",
  lastLabel: "前回の送信",
  nextLabel: "次回の送信",
  result: {
    sent: "受信されました",
    rejected: "受信側に拒否されました",
    redirected: "送信先が転送を返したため送信しませんでした",
    rateLimited: "受信側から待機を求められました",
    unavailable: "受信側が利用できませんでした",
    unreachable: "受信側に接続できませんでした",
  },
  turnedOn: "バージョン情報の共有をオンにしました。",
  turnedOff: "バージョン情報の共有をオフにしました。今後は何も送信されません。",
  saveFailed: "保存できませんでした。もう一度お試しください。",
  details: "詳しくはドキュメントへ",
  onboardingTitle: "バージョン情報を共有しますか？",
  onboardingHelp:
    "このインストールが動かしているバージョンを ProjectFlare のメンテナーに伝えることができます。任意の機能で、送信を選ばない限りオフのままです。あとから「設定 → システム」でいつでも変更できます。",
  choiceLabel: "バージョン情報の共有",
  choiceSend: "バージョン情報を送信する",
  choiceKeepOff: "送信しない",
} as const;
