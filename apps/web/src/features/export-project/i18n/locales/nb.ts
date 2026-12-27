import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "Eksport",
  description:
    "Last ned prosjektets data som ZIP: oppgaver (CSV og JSON), kommentarer, historikk, wikien (Markdown), medlemmer og innstillinger.",
  withFiles: "Ta med vedlegg",
  download: "Last ned ZIP",
  working: "Eksporterer…",
  progress: "{{kind}} {{done}} / {{total}}",
  done: "Lastet ned {{name}}",
  failed: "Prosjektet kunne ikke eksporteres",
} satisfies LocaleTranslation<typeof exportProjectJa, "nb">;
