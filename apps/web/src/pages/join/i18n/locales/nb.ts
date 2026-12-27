import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "Bli med i {{workspace}}",
  invitedBy: "{{name}} inviterte deg.",
  details: "Du blir med som {{email}} med rollen {{role}}.",
  project: "Du blir med i prosjektet «{{name}}» som {{role}}.",
  accept: "Godta invitasjonen",
  joined: "Du er nå med.",
  open: "Åpne",
  accepting: "Blir med…",
  invalid: "Denne invitasjonen kan ikke brukes",
  invalidHelp:
    "Den er utløpt, tilbakekalt eller allerede brukt. Be personen som inviterte deg, om å sende den på nytt.",
  mismatch: "Denne invitasjonen er til {{email}}. Logg inn med den e-postadressen.",
  signedInAs: "Logget inn som {{email}}",
  noAccessTitle: "Du er ikke med i noen organisasjon ennå",
  noAccessHelp:
    "ProjectFlare krever invitasjon. Be en administrator i organisasjonen om å invitere denne e-postadressen, og åpne siden på nytt for å bli med.",
  reload: "Last inn på nytt",
  setupTitle: "Sett opp Cloudflare Access",
  setupHelp:
    "Distribusjonen er ferdig. ProjectFlare kjører bak Cloudflare Access, som forteller hvem som logger inn. Før det er satt opp, kan ingen logge inn.",
  setupAccessApp:
    "Åpne Zero Trust → Access → Applications i Cloudflare-dashbordet, legg til en selvhostet applikasjon for {{host}}, og gi den en policy som slipper inn teamet ditt (for eksempel e-postdomenet ditt).",
  setupVariables:
    "Under Workers & Pages → denne Workeren → Settings → Variables and Secrets legger du til ACCESS_TEAM_DOMAIN (f.eks. acme.cloudflareaccess.com) og ACCESS_AUD (applikasjonens Application Audience (AUD) Tag).",
  setupSignIn: "Last inn denne siden på nytt og logg inn. Den første som logger inn, blir organisasjonens eier.",
  setupGuide: "Åpne oppsettsveiledningen",
} satisfies LocaleTranslation<typeof joinJa, "nb">;
