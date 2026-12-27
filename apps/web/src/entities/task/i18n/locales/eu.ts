import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "Egiteko",
    in_progress: "Martxan",
    review: "Berrikusketa",
    done: "Eginda",
    archived: "Artxibatuta",
  },
  priority: {
    low: "baxua",
    medium: "ertaina",
    high: "altua",
    urgent: "premiazkoa",
  },
  filter: {
    open: "Irekita",
    review: "Berrikusketa",
    done: "Eginda",
    overdue: "Atzeratuta",
  },
  tasks: "Zereginak",
  count: "{{count}} zeregin",
  field: {
    description: "Deskribapena",
  },
  noDescription: "Deskribapenik ez",
} satisfies LocaleTranslation<typeof taskJa, "eu">;
