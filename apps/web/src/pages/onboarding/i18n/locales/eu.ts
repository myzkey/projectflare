import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingPageJa } from "../ja";

export default {
  progress: "{{step}}/{{total}} urratsa",
  organizationTitle: "Ongi etorri ProjectFlarera",
  organizationHelp: "Lehenik, eman izena zure taldearen erakundeari eta zuri. Biak alda ditzakezu geroago ezarpenetan.",
  language: "Hizkuntza / Language",
  languageHelp: "Aplikazioaren hizkuntza nabigatzaile honetan. Geroago alda dezakezu Ezarpen pertsonaletan.",
  organizationName: "Erakundearen izena",
  organizationPlaceholder: "adib. Adibide S.A.",
  yourName: "Zure bistaratzeko izena",
  yourNameHelp: "Zuri esleitutako zereginetan eta zure iruzkinetan erakusten da.",
  sampleTitle: "Adibide-proiektua",
  sampleHelp: "“{{name}}” proiektuak adibideko zereginak, Gantt diagrama bat eta wikiko orriak ditu.",
  sampleChoice: "Zer egin adibidearekin?",
  keepSample: "Mantendu gauzak probatzeko (geroago ken dezakezu)",
  removeSample: "Kendu eta hasi hutsetik",
  projectTitle: "Sortu zure lehen proiektua",
  projectHelp: "Zure taldearen lana biltzen den lekua. Izen bat nahikoa da; datak eta kideak gero etor daitezke.",
  projectName: "Proiektuaren izena",
  projectPlaceholder: "adib. Webgunearen berrdiseinua",
  inviteTitle: "Gonbidatu zure taldea",
  inviteHelp:
    "Gonbidatu zurekin lan egiten dutenak helbide elektronikoz. Geroago ere gonbida ditzakezu Erakundearen ezarpenak → Gonbidapenak atalean.",
  invitedSoFar: "Gonbidatuak ({{count}}): {{emails}}",
  unsentInvite: "Idatzi duzun helbidea ez da gonbidatu oraindik. Sakatu “Bidali gonbidapena”, edo ezabatu jarraitzeko.",
  next: "Hurrengoa",
  back: "Atzera",
  skip: "Saltatu",
  finish: "Hasi",
  saving: "Gordetzen…",
  failed: "Ezin izan da gorde: {{message}}",
} satisfies LocaleTranslation<typeof onboardingPageJa, "eu">;
