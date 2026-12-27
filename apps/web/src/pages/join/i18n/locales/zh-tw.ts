import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "加入 {{workspace}}",
  invitedBy: "{{name}} 邀請了你。",
  details: "你將以 {{email}} 的身分、{{role}}角色加入。",
  project: "你將以{{role}}身分加入專案「{{name}}」。",
  accept: "接受邀請",
  joined: "已加入。",
  open: "開啟",
  accepting: "加入中…",
  invalid: "此邀請無法使用",
  invalidHelp: "邀請已過期、已被撤銷或已被使用。請聯絡邀請你的人重新傳送。",
  mismatch: "此邀請是寄給 {{email}} 的。請使用該電子郵件地址重新登入。",
  signedInAs: "已以 {{email}} 登入",
  noAccessTitle: "你尚未加入任何組織",
  noAccessHelp: "ProjectFlare 僅限受邀使用。請聯絡組織管理員邀請此電子郵件地址，受邀後再次開啟此頁面即可加入。",
  reload: "重新載入",
  setupTitle: "請設定 Cloudflare Access",
  setupHelp:
    "部署已完成。為確認登入者的身分，ProjectFlare 在 Cloudflare Access 後方運作。在完成設定之前，任何人都無法登入。",
  setupAccessApp:
    "在 Cloudflare 儀表板的 Zero Trust → Access → Applications 中，為 {{host}} 新增一個自行託管的應用程式，並為其加上允許你的團隊（例如你的電子郵件網域）的政策。",
  setupVariables:
    "在 Workers & Pages → 此 Worker → Settings → Variables and Secrets 中，新增 ACCESS_TEAM_DOMAIN（例如 acme.cloudflareaccess.com）和 ACCESS_AUD（應用程式的 Application Audience (AUD) Tag）。",
  setupSignIn: "重新載入此頁面並登入。第一個登入的人將成為組織的擁有者。",
  setupGuide: "檢視設定指南",
} satisfies LocaleTranslation<typeof joinJa, "zh-TW">;
