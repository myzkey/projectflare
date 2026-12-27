import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingPageJa } from "../ja";

export default {
  progress: "Trinn {{step}} av {{total}}",
  organizationTitle: "Velkommen til ProjectFlare",
  organizationHelp: "Gi først navn til teamets organisasjon og deg selv. Du kan endre begge senere i innstillingene.",
  language: "Språk",
  languageHelp: "Appens språk i denne nettleseren. Du kan endre det senere i Personlige innstillinger.",
  organizationName: "Organisasjonsnavn",
  organizationPlaceholder: "f.eks. Acme AS",
  yourName: "Visningsnavnet ditt",
  yourNameHelp: "Vises på oppgavene du er ansvarlig for, og på kommentarene dine.",
  sampleTitle: "Eksempelprosjektet",
  sampleHelp: "«{{name}}» har eksempeloppgaver, et Gantt-diagram og wikisider.",
  sampleChoice: "Hva skal skje med eksempelet?",
  keepSample: "Behold det for å prøve ting ut (du kan fjerne det senere)",
  removeSample: "Fjern det og start tomt",
  projectTitle: "Opprett ditt første prosjekt",
  projectHelp: "Der teamets arbeid samles. Et navn er nok; datoer og medlemmer kan komme senere.",
  projectName: "Prosjektnavn",
  projectPlaceholder: "f.eks. Nytt nettstedsdesign",
  inviteTitle: "Inviter teamet ditt",
  inviteHelp:
    "Inviter dem du jobber med, via e-post. Du kan også invitere senere fra Organisasjonsinnstillinger → Invitasjoner.",
  invitedSoFar: "Invitert ({{count}}): {{emails}}",
  unsentInvite: "Adressen du skrev, er ikke invitert ennå. Trykk «Send invitasjon», eller tøm feltet for å gå videre.",
  next: "Neste",
  back: "Tilbake",
  skip: "Hopp over",
  finish: "Kom i gang",
  saving: "Lagrer…",
  failed: "Kunne ikke lagre: {{message}}",
} satisfies LocaleTranslation<typeof onboardingPageJa, "nb">;
