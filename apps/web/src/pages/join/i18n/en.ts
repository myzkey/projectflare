import type { TranslationOf } from "@/shared/i18n";
import type { joinJa } from "./ja";

export const joinEn = {
  inviteTitle: "Join {{workspace}}",
  invitedBy: "{{name}} invited you.",
  details: "You join as {{email}} with the {{role}} role.",
  project: "You join the project “{{name}}” as {{role}}.",
  accept: "Accept invitation",
  joined: "You have joined.",
  open: "Open",
  accepting: "Joining…",
  invalid: "This invitation can't be used",
  invalidHelp: "It expired, was revoked or was already used. Ask the person who invited you to send it again.",
  mismatch: "This invitation is for {{email}}. Sign in with that email address.",
  signedInAs: "Signed in as {{email}}",
  noAccessTitle: "You're not in an organization yet",
  noAccessHelp:
    "ProjectFlare is invite-only. Ask an organization admin to invite this email address, then open the page again to join.",
  reload: "Reload",
} as const satisfies TranslationOf<typeof joinJa>;
