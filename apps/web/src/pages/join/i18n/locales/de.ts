import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "{{workspace}} beitreten",
  invitedBy: "{{name}} hat Sie eingeladen.",
  details: "Sie treten als {{email}} mit der Rolle {{role}} bei.",
  project: "Sie treten dem Projekt „{{name}}“ als {{role}} bei.",
  accept: "Einladung annehmen",
  joined: "Sie sind beigetreten.",
  open: "Öffnen",
  accepting: "Beitritt läuft…",
  invalid: "Diese Einladung kann nicht verwendet werden",
  invalidHelp:
    "Sie ist abgelaufen, wurde widerrufen oder bereits verwendet. Bitten Sie die Person, die Sie eingeladen hat, sie erneut zu senden.",
  mismatch: "Diese Einladung gilt für {{email}}. Melden Sie sich mit dieser E-Mail-Adresse an.",
  signedInAs: "Angemeldet als {{email}}",
  noAccessTitle: "Sie gehören noch keiner Organisation an",
  noAccessHelp:
    "ProjectFlare ist nur auf Einladung zugänglich. Bitten Sie einen Admin der Organisation, diese E-Mail-Adresse einzuladen, und öffnen Sie die Seite dann erneut, um beizutreten.",
  reload: "Neu laden",
  setupTitle: "Cloudflare Access einrichten",
  setupHelp:
    "Die Bereitstellung ist abgeschlossen. ProjectFlare läuft hinter Cloudflare Access, das ihm mitteilt, wer sich anmeldet. Solange es nicht eingerichtet ist, kann sich niemand anmelden.",
  setupAccessApp:
    "Öffnen Sie im Cloudflare-Dashboard Zero Trust → Access → Applications, fügen Sie eine selbst gehostete Anwendung für {{host}} hinzu und geben Sie ihr eine Richtlinie, die Ihr Team zulässt (zum Beispiel Ihre E-Mail-Domain).",
  setupVariables:
    "Fügen Sie unter Workers & Pages → dieser Worker → Settings → Variables and Secrets ACCESS_TEAM_DOMAIN (z. B. acme.cloudflareaccess.com) und ACCESS_AUD (das Application Audience (AUD) Tag der Anwendung) hinzu.",
  setupSignIn:
    "Laden Sie diese Seite neu und melden Sie sich an. Die erste Person, die sich anmeldet, wird Eigentümer der Organisation.",
  setupGuide: "Einrichtungsanleitung öffnen",
} satisfies LocaleTranslation<typeof joinJa, "de">;
