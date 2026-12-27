import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "加入 {{workspace}}",
  invitedBy: "{{name}} 邀请了你。",
  details: "你将以 {{email}} 的身份、{{role}}角色加入。",
  project: "你将以{{role}}身份加入项目“{{name}}”。",
  accept: "接受邀请",
  joined: "已加入。",
  open: "打开",
  accepting: "正在加入…",
  invalid: "此邀请无法使用",
  invalidHelp: "邀请已过期、已被撤销或已被使用。请联系邀请你的人重新发送。",
  mismatch: "此邀请是发给 {{email}} 的。请使用该邮箱地址重新登录。",
  signedInAs: "已以 {{email}} 登录",
  noAccessTitle: "你还没有加入任何组织",
  noAccessHelp: "ProjectFlare 仅限受邀使用。请联系组织管理员邀请此邮箱地址，受邀后再次打开此页面即可加入。",
  reload: "重新加载",
  setupTitle: "请设置 Cloudflare Access",
  setupHelp:
    "部署已完成。为确认登录者的身份，ProjectFlare 运行在 Cloudflare Access 之后。在完成设置之前，任何人都无法登录。",
  setupAccessApp:
    "在 Cloudflare 控制台的 Zero Trust → Access → Applications 中，为 {{host}} 添加一个自托管应用，并为其添加允许你的团队（例如你的邮箱域名）的策略。",
  setupVariables:
    "在 Workers & Pages → 此 Worker → Settings → Variables and Secrets 中，添加 ACCESS_TEAM_DOMAIN（例如 acme.cloudflareaccess.com）和 ACCESS_AUD（应用的 Application Audience (AUD) Tag）。",
  setupSignIn: "重新加载此页面并登录。第一个登录的人将成为组织的所有者。",
  setupGuide: "查看设置指南",
} satisfies LocaleTranslation<typeof joinJa, "zh-CN">;
