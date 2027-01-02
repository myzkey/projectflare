import type { TranslationOf } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "./ja";

export const shareDiagnosticsEn = {
  title: "Diagnostics",
  help: "Versions, readiness and counts of background work, to add to a bug report or a question. Nothing is sent automatically: check it, copy it and share it yourself.",
  notAvailable: "Only owners and admins of the organization set up first can see the diagnostics.",
  show: "Show diagnostics",
  refresh: "Refresh",
  preview: "What will be copied",
  review: "Check it before you share it. It holds no names, email addresses, URLs, tokens, or task and wiki content.",
  copy: "Copy diagnostics",
  copied: "Diagnostics copied.",
  loadFailed: "Could not get the diagnostics. Try again.",
  report: "Report a problem on GitHub",
} as const satisfies TranslationOf<typeof shareDiagnosticsJa>;
