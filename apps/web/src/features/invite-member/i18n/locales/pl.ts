import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "Zaproś członka",
  title: "Zaproś do organizacji",
  project: "Projekt do dołączenia (opcjonalnie)",
  noProject: "Brak (tylko organizacja)",
  email: "Adres e-mail osoby zapraszanej",
  send: "Wyślij zaproszenie",
  sent: "Wysłano zaproszenie na adres {{email}}.",
  added: "Dodano {{email}} do projektu.",
  notSent: "Nie wysłano wiadomości e-mail. Wyślij ten link do {{email}} (ważny do {{date}}).",
  link: "Link z zaproszeniem",
  copy: "Kopiuj",
  copied: "Skopiowano link z zaproszeniem.",
  hint: "Zaproszone osoby dołączają po zalogowaniu się tym adresem e-mail. Najpierw polityka Cloudflare Access musi zezwalać na logowanie z tego adresu (lub jego domeny).",
  accessGuide: "Jak zezwolić w Access",
} satisfies LocaleTranslation<typeof inviteMemberJa, "pl">;
