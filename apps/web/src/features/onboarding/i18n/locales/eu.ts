import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingJa } from "../ja";

export default {
  checklistTitle: "Lehen urratsak",
  checklistProgress: "{{done}}/{{total}} eginda",
  hideChecklist: "Ezkutatu",
  done: "Eginda",
  sampleTitle: "Kendu adibide-proiektua",
  sampleHelp: "“{{name}}” gauzak probatzeko dago. Kendu bere zeregin eta wikiarekin behar ez duzunean.",
  removeSample: "Kendu",
  removeSampleConfirm: "Honek “{{name}}” kentzen du bere zeregin, wiki eta fitxategiekin. Ezin da desegin.",
  removeSampleConfirmButton: "Kendu",
  cancel: "Utzi",
  sampleRemoved: "Adibide-proiektua kendu da.",
  projectTitle: "Sortu zure lehen proiektua",
  projectHelp: "Zure taldearen lana biltzen den lekua. Izen bat nahikoa da hasteko.",
  createProject: "Sortu",
  inviteTitle: "Gonbidatu zure taldea",
  inviteHelp: "Gonbidatu jendea helbide elektronikoz. Mezua bidali ezin denean, gonbidapen-esteka parteka dezakezu.",
  invite: "Gonbidatu",
  updatesTitle: "Prestatu eguneratzeetarako",
  updatesHelp:
    "Erregistratu deploy hook bat behin, eta bertsio berriak administrazio-pantailatik instalatu ahal izango dira.",
  openUpdates: "Ireki ezarpenak",
  welcomeTitle: "Ongi etorri {{workspace}} erakundera",
  welcomeHelp: "Hiru leku zure taldearen lana ProjectFlaren hasteko:",
  welcomeMyTasks: "Nire zereginak: zuri esleitutako zereginak, epemuga hurbilenekoak lehenik.",
  welcomeMentions: "Jakinarazpenak: @aipamenak eta esleipenak. Idatzi “@izena” iruzkin batean norbaiti jakinarazteko.",
  welcomeProfile: "Ezarpen pertsonalak: zure bistaratzeko izena eta hizkuntza.",
  openProfile: "Ireki ezarpen pertsonalak",
  start: "Hasi",
} satisfies LocaleTranslation<typeof onboardingJa, "eu">;
