import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "Esportatu",
  description:
    "Deskargatu proiektu honen datuak ZIP gisa: zereginak (CSV eta JSON), iruzkinak, historia, wikia (Markdown), kideak eta ezarpenak.",
  withFiles: "Sartu eranskinak",
  download: "Deskargatu ZIPa",
  working: "Esportatzen…",
  progress: "{{kind}}: {{done}}/{{total}}",
  done: "Deskargatu da: {{name}}",
  failed: "Ezin izan da proiektua esportatu",
} satisfies LocaleTranslation<typeof exportProjectJa, "eu">;
