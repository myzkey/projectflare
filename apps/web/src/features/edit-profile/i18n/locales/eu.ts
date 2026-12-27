import type { LocaleTranslation } from "@/shared/i18n";
import type { editProfileJa } from "../ja";

export default {
  title: "Profila",
  name: "Bistaratzeko izena",
  nameHint: "Zuri esleitutako zereginetan, zure iruzkinetan eta kideen zerrendetan erakusten da.",
  email: "Helbide elektronikoa",
  emailHint: "Cloudflare Access bidez saioa hasteko erabili duzun helbide elektronikoa. Ezin da hemen aldatu.",
  saved: "Profila gorde da.",
  invalidName: "Idatzi 1 eta 80 karaktere arteko bistaratzeko izen bat.",
} satisfies LocaleTranslation<typeof editProfileJa, "eu">;
