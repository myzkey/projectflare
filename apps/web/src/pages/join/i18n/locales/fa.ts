import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "پیوستن به {{workspace}}",
  invitedBy: "{{name}} شما را دعوت کرده است.",
  details: "با {{email}} و نقش {{role}} می‌پیوندید.",
  project: "با نقش {{role}} به پروژهٔ «{{name}}» می‌پیوندید.",
  accept: "پذیرفتن دعوت",
  joined: "پیوستید.",
  open: "باز کردن",
  accepting: "در حال پیوستن…",
  invalid: "این دعوت قابل استفاده نیست",
  invalidHelp: "منقضی، لغو یا قبلاً استفاده شده است. از کسی که شما را دعوت کرده بخواهید دوباره آن را بفرستد.",
  mismatch: "این دعوت برای {{email}} است. با همین نشانی ایمیل وارد شوید.",
  signedInAs: "واردشده با {{email}}",
  noAccessTitle: "هنوز در هیچ سازمانی نیستید",
  noAccessHelp:
    "ProjectFlare فقط با دعوت است. از یکی از مدیران سازمان بخواهید این نشانی ایمیل را دعوت کند، سپس برای پیوستن دوباره صفحه را باز کنید.",
  reload: "بارگذاری دوباره",
  setupTitle: "راه‌اندازی Cloudflare Access",
  setupHelp:
    "استقرار انجام شد. ProjectFlare پشت Cloudflare Access اجرا می‌شود که به آن می‌گوید چه کسی وارد می‌شود. تا وقتی راه‌اندازی نشود، هیچ‌کس نمی‌تواند وارد شود.",
  setupAccessApp:
    "در داشبورد Cloudflare، Zero Trust ← Access ← Applications را باز کنید، یک برنامهٔ self-hosted برای {{host}} اضافه کنید و سیاستی به آن بدهید که به تیم شما (مثلاً دامنهٔ ایمیلتان) اجازه دهد.",
  setupVariables:
    "در Workers & Pages ← این Worker ← Settings ← Variables and Secrets، مقدارهای ACCESS_TEAM_DOMAIN (مثلاً acme.cloudflareaccess.com) و ACCESS_AUD (مقدار Application Audience (AUD) Tag برنامه) را اضافه کنید.",
  setupSignIn: "این صفحه را دوباره بارگذاری کنید و وارد شوید. نخستین کسی که وارد شود مالک سازمان می‌شود.",
  setupGuide: "باز کردن راهنمای راه‌اندازی",
} satisfies LocaleTranslation<typeof joinJa, "fa">;
