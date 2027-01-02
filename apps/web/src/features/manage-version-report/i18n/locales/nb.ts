import type { LocaleTranslation } from "@/shared/i18n";
import type { manageVersionReportJa } from "../ja";

export default {
  title: "Versjonsrapport",
  help: "Valgfritt. Forteller vedlikeholderen av ProjectFlare hvilken versjon denne installasjonen kjører, slik at støtte og sikkerhetsrettelser kan planlegges. Ingenting sendes før en administrator slår det på. Det er atskilt fra oppdateringssjekken.",
  notAvailable: "Bare eiere og administratorer av organisasjonen som ble satt opp først, kan se denne innstillingen.",
  managed:
    "Leverandøren din drifter denne installasjonen og kjenner allerede versjonen. Ingen versjonsrapport sendes herfra.",
  loadFailed: "Kunne ikke laste innstillingene for versjonsrapporten. Last inn siden på nytt for å prøve igjen.",
  switchLabel: "Send versjonsrapporten",
  stateOn: "På. En rapport sendes omtrent én gang i døgnet.",
  stateBlocked: "På, men ingenting sendes akkurat nå.",
  stateOff: "Av. Ingenting sendes.",
  stateUnchosen: "Ingen har valgt ennå, så den er av. Ingenting sendes.",
  blocked: {
    forcedOff:
      "Denne installasjonen tvinger rapporten av med variabelen VERSION_REPORT. Ingenting sendes, og den kan ikke slås på her.",
    noDestination:
      "Ingen mottaker er konfigurert (variabelen VERSION_REPORT_URL), så ingenting kan sendes. Rapporten kan ikke slås på før en mottaker er satt.",
    invalidDestination:
      "Mottakeren i VERSION_REPORT_URL er ikke en enkel https-adresse, så ingenting sendes, og rapporten kan ikke slås på.",
    build:
      "Denne utrullingen har ingen offisiell bygg-ID (12 heksadesimale tegn), så ingenting sendes, og rapporten kan ikke slås på. Rull ut med det offisielle utrullingsskriptet.",
    unreportable:
      "Feltet {{field}} i denne utrullingen har ikke en form rapporten kan bære, så ingenting sendes, og rapporten kan ikke slås på.",
  },
  whatLabel: "Hva som sendes",
  whatValue:
    "Bare de seks feltene som vises nedenfor. Ingen navn, e-postadresser, URL-er, antall eller innhold fra oppgaver og wiki.",
  destinationLabel: "Mottaker",
  destinationNone: "Ikke konfigurert",
  frequencyLabel: "Hvor ofte",
  frequencyValue: "Omtrent én gang hver 24. time",
  retentionLabel: "Hvor lenge det lagres",
  retentionValue:
    "Slettes 60 dager etter den siste rapporten. Mottakerens database kan fortsatt gjenopprette en slettet oppføring i opptil 30 dager til.",
  stopLabel: "Slik stopper du det",
  stopValue:
    "Slå det av her når som helst: Fra da av sendes ingenting. Å sette variabelen VERSION_REPORT til off stopper det også.",
  payloadLabel: "Dette sender denne installasjonen",
  idPlaceholder: "tilfeldig ID, som lages når du slår dette på",
  idLabel: "Instans-ID",
  idHelp:
    "En tilfeldig ID som ikke er laget av noe om deg, organisasjonen din eller serveren din. Den forblir den samme når du slår rapporten av og på igjen.",
  newId: "Lag en ny ID",
  newIdDone: "En ny ID ble laget.",
  lastLabel: "Siste forsøk",
  nextLabel: "Neste rapport",
  result: {
    sent: "Mottatt",
    rejected: "Avvist av mottakeren",
    redirected: "Ikke sendt: Mottakeren svarte med en omdirigering",
    rateLimited: "Mottakeren ba om å vente",
    unavailable: "Mottakeren var ikke tilgjengelig",
    unreachable: "Mottakeren kunne ikke nås",
  },
  turnedOn: "Versjonsrapporten er på.",
  turnedOff: "Versjonsrapporten er av. Ingenting sendes lenger.",
  saveFailed: "Kunne ikke lagre. Prøv igjen.",
  details: "Detaljer i dokumentasjonen",
  onboardingTitle: "Dele versjonen som kjører?",
  onboardingHelp:
    "ProjectFlare kan fortelle vedlikeholderen hvilken versjon denne installasjonen kjører. Det er valgfritt og forblir av så lenge du ikke velger å sende. Du kan endre det når som helst under Innstillinger → System.",
  choiceLabel: "Versjonsrapport",
  choiceSend: "Send versjonsrapporten",
  choiceKeepOff: "Ikke send",
} satisfies LocaleTranslation<typeof manageVersionReportJa, "nb">;
