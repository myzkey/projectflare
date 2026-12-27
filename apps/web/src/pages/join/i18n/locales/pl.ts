import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "Dołącz do {{workspace}}",
  invitedBy: "{{name}} zaprasza Cię.",
  details: "Dołączasz jako {{email}} z rolą: {{role}}.",
  project: "Dołączasz do projektu „{{name}}” z rolą: {{role}}.",
  accept: "Przyjmij zaproszenie",
  joined: "Dołączono.",
  open: "Otwórz",
  accepting: "Dołączanie…",
  invalid: "Tego zaproszenia nie można użyć",
  invalidHelp: "Wygasło, zostało odwołane lub zostało już użyte. Poproś osobę zapraszającą o ponowne wysłanie.",
  mismatch: "To zaproszenie jest dla {{email}}. Zaloguj się tym adresem e-mail.",
  signedInAs: "Zalogowano jako {{email}}",
  noAccessTitle: "Nie należysz jeszcze do żadnej organizacji",
  noAccessHelp:
    "ProjectFlare działa tylko na zaproszenie. Poproś administratora organizacji o zaproszenie tego adresu e-mail, a następnie otwórz stronę ponownie, aby dołączyć.",
  reload: "Odśwież",
  setupTitle: "Skonfiguruj Cloudflare Access",
  setupHelp:
    "Wdrożenie zakończone. ProjectFlare działa za Cloudflare Access, który informuje, kto się loguje. Dopóki nie zostanie skonfigurowany, nikt nie może się zalogować.",
  setupAccessApp:
    "W panelu Cloudflare otwórz Zero Trust → Access → Applications, dodaj aplikację self-hosted dla {{host}} i nadaj jej politykę, która dopuszcza Twój zespół (np. Twoją domenę e-mail).",
  setupVariables:
    "W Workers & Pages → ten Worker → Settings → Variables and Secrets dodaj ACCESS_TEAM_DOMAIN (np. acme.cloudflareaccess.com) i ACCESS_AUD (Application Audience (AUD) Tag aplikacji).",
  setupSignIn: "Odśwież tę stronę i zaloguj się. Pierwsza zalogowana osoba zostaje właścicielem organizacji.",
  setupGuide: "Otwórz przewodnik konfiguracji",
} satisfies LocaleTranslation<typeof joinJa, "pl">;
