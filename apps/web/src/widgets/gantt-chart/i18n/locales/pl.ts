import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "Wykres Gantta",
  scale: {
    label: "Skala",
    day: "Dzień",
    week: "Tydzień",
    month: "Miesiąc",
  },
  today: "Dziś",
  fitAll: "Dopasuj wszystko",
  fitAllHint: "Przełącz na skalę, która pokazuje wszystkie zaplanowane zadania",
  showToday: "Przejdź do dziś",
  showUndated: "Pokaż niezaplanowane",
  undated: "Bez dat",
  empty: "Brak zaplanowanych zadań. Ustaw datę rozpoczęcia lub termin, aby zobaczyć tu zadanie.",
  datedCount: "Zaplanowane: {{dated}} z {{total}}",
  dragHint: "Przeciągnij pasek, aby go przesunąć, lub jego krawędzie, aby zmienić datę rozpoczęcia lub termin.",
  dependencies: "Zależności",
  columns: {
    task: "Zadanie",
    start: "Początek",
    due: "Termin",
  },
  legend: "Legenda",
  weekend: "Weekend",
  previous: "Wcześniejsze daty",
  next: "Późniejsze daty",
  landscape: "Obróć do poziomu, aby zobaczyć więcej dat",
} satisfies LocaleTranslation<typeof ganttJa, "pl">;
