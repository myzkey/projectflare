import type { LocaleTranslation } from "@/shared/i18n";
import type { manageVersionReportJa } from "../ja";

export default {
  title: "Bertsio-txostena",
  help: "Aukerakoa. ProjectFlare-ren mantentzaileari adierazten dio instalazio honek zein bertsio darabilen, laguntza eta segurtasun-konponketak planifikatzeko. Ez da ezer bidaltzen administratzaile batek aktibatu arte. Eguneratzeen egiaztapenetik bereizita dago.",
  notAvailable:
    "Lehenengo konfiguratutako erakundearen jabeek eta administratzaileek soilik ikus dezakete ezarpen hau.",
  managed:
    "Zure hornitzaileak kudeatzen du instalazio hau, eta badaki jada zein bertsio duen. Hemendik ez da bertsio-txostenik bidaltzen.",
  loadFailed: "Ezin izan dira bertsio-txostenaren ezarpenak kargatu. Kargatu orria berriro, berriz saiatzeko.",
  switchLabel: "Bidali bertsio-txostena",
  stateOn: "Aktibatuta. Txosten bat bidaltzen da egunean behin, gutxi gorabehera.",
  stateBlocked: "Aktibatuta, baina une honetan ez da ezer bidaltzen.",
  stateOff: "Desaktibatuta. Ez da ezer bidaltzen.",
  stateUnchosen: "Oraindik inork ez du aukeratu; beraz, desaktibatuta dago. Ez da ezer bidaltzen.",
  blocked: {
    forcedOff:
      "Instalazio honek txostena desaktibatzera behartzen du VERSION_REPORT aldagaiarekin. Ez da ezer bidaltzen, eta ezin da hemen aktibatu.",
    noDestination:
      "Ez dago helmugarik konfiguratuta (VERSION_REPORT_URL aldagaia); beraz, ezin da ezer bidali. Txostena ezin da aktibatu helmuga bat ezarri arte.",
    invalidDestination:
      "VERSION_REPORT_URL aldagaiko helmuga ez da https helbide soil bat; beraz, ez da ezer bidaltzen eta txostena ezin da aktibatu.",
    build:
      "Hedapen honek ez du build-identifikatzaile ofizialik (12 karaktere hamaseitar); beraz, ez da ezer bidaltzen eta txostena ezin da aktibatu. Hedatu hedapen-script ofizialarekin.",
    unreportable:
      "Hedapen honen {{field}} eremuak ez du txostenak eraman dezakeen formarik; beraz, ez da ezer bidaltzen eta txostena ezin da aktibatu.",
  },
  whatLabel: "Zer bidaltzen den",
  whatValue:
    "Behean ageri diren sei eremuak soilik. Ez izenik, ez helbide elektronikorik, ez URLrik, ez kopururik, ez zereginen edo wikiaren edukirik.",
  destinationLabel: "Helmuga",
  destinationNone: "Konfiguratu gabe",
  frequencyLabel: "Maiztasuna",
  frequencyValue: "24 orduan behin, gutxi gorabehera",
  retentionLabel: "Zenbat denbora gordetzen den",
  retentionValue:
    "Azken txostenetik 60 egunera ezabatzen da. Hartzailearen datu-baseak ezabatutako erregistro bat beste 30 egunez leheneratu dezake gehienez.",
  stopLabel: "Nola gelditu",
  stopValue:
    "Desaktibatu hemen edozein unetan: une horretatik aurrera ez da ezer bidaltzen. VERSION_REPORT aldagaia off balioan jartzeak ere gelditzen du.",
  payloadLabel: "Instalazio honek bidaltzen duena",
  idPlaceholder: "ausazko identifikatzailea, aktibatzean sortzen dena",
  idLabel: "Instantziaren identifikatzailea",
  idHelp:
    "Ausazko identifikatzaile bat da, zuri, zure erakundeari edo zure zerbitzariari buruzko ezertatik sortzen ez dena. Berdin jarraitzen du txostena desaktibatu eta berriro aktibatzen baduzu.",
  newId: "Sortu identifikatzaile berria",
  newIdDone: "Identifikatzaile berria sortu da.",
  lastLabel: "Azken saiakera",
  nextLabel: "Hurrengo txostena",
  result: {
    sent: "Jasota",
    rejected: "Hartzaileak baztertu du",
    redirected: "Ez da bidali: helmugak birbideratze batekin erantzun du",
    rateLimited: "Hartzaileak itxaroteko eskatu du",
    unavailable: "Hartzailea ez zegoen erabilgarri",
    unreachable: "Ezin izan da hartzailearekin konektatu",
  },
  turnedOn: "Bertsio-txostena aktibatuta dago.",
  turnedOff: "Bertsio-txostena desaktibatuta dago. Ez da gehiago ezer bidaltzen.",
  saveFailed: "Ezin izan da gorde. Saiatu berriro.",
  details: "Xehetasunak dokumentazioan",
  onboardingTitle: "Martxan dagoen bertsioa partekatu?",
  onboardingHelp:
    "ProjectFlare-k bere mantentzaileari adieraz diezaioke instalazio honek zein bertsio darabilen. Aukerakoa da, eta desaktibatuta jarraitzen du bidaltzea aukeratzen ez duzun bitartean. Edozein unetan alda dezakezu Ezarpenak → Sistema atalean.",
  choiceLabel: "Bertsio-txostena",
  choiceSend: "Bidali bertsio-txostena",
  choiceKeepOff: "Ez bidali",
} satisfies LocaleTranslation<typeof manageVersionReportJa, "eu">;
