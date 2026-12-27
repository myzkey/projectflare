import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "Eksport",
  description:
    "Pobierz dane tego projektu jako ZIP: zadania (CSV i JSON), komentarze, historię, wiki (Markdown), członków i ustawienia.",
  withFiles: "Dołącz załączniki",
  download: "Pobierz ZIP",
  working: "Eksportowanie…",
  progress: "{{kind}}: {{done}} z {{total}}",
  done: "Pobrano {{name}}",
  failed: "Nie udało się wyeksportować projektu",
} satisfies LocaleTranslation<typeof exportProjectJa, "pl">;
