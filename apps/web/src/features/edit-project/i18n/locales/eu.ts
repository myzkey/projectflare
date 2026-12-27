import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "Proiektuaren ezarpenak",
  general: "Xehetasunak",
  help: "Deskribapena eta epea ikuspegi orokorreko Proiektu honi buruz atalean agertzen dira.",
  icon: "Ikonoa",
  color: "Kolorea",
  none: "Bat ere ez",
  colors: {
    blue: "Urdina",
    teal: "Urdin-berdea",
    violet: "Morea",
    amber: "Anbar-kolorea",
    rose: "Arrosa",
    green: "Berdea",
  },
  otherIcon: "Beste emoji bat",
  otherIconHelp: "Idatzi edo itsatsi zerrendan ez dagoen emoji bat.",
  iconRule: "Aukeratu emoji bakar bat ikonorako.",
  key: "Gakoa",
  keyHelp: "Zereginen IDen hasiera ({{example}}): 2–6 letra edo zenbaki, letraz hasita, bakarra erakundean.",
  keyChangeWarning:
    "Gako berri batek proiektu honetako zeregin guztien IDa aldatzen du: {{key}}-1 eta abar. ID zaharrak dituzten estekek eta oharrek ez dituzte gehiago aurkituko.",
  keyRule: "Erabili 2–6 letra edo zenbaki, letraz hasita.",
  keyTaken: "Beste proiektu batek erabiltzen du gako hau.",
  failed: "Ezin izan da gorde: {{message}}",
  periodRule: "Amaiera-data hasiera-data bera edo geroagokoa izan behar da.",
  saved: "Proiektua eguneratu da.",
  adminsOnly: "Proiektuaren administratzaileek bakarrik edita dezakete.",
} satisfies LocaleTranslation<typeof editProjectJa, "eu">;
