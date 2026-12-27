import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "Exporter",
  description:
    "Téléchargez les données de ce projet au format ZIP : tâches (CSV et JSON), commentaires, historique, wiki (Markdown), membres et paramètres.",
  withFiles: "Inclure les pièces jointes",
  download: "Télécharger le ZIP",
  working: "Exportation…",
  progress: "{{kind}} {{done}} / {{total}}",
  done: "{{name}} téléchargé",
  failed: "Le projet n’a pas pu être exporté",
} satisfies LocaleTranslation<typeof exportProjectJa, "fr">;
