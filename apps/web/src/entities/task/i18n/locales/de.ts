import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "Zu erledigen",
    in_progress: "In Arbeit",
    done: "Erledigt",
    archived: "Archiviert",
  },
  priority: {
    low: "niedrig",
    medium: "mittel",
    high: "hoch",
    urgent: "dringend",
  },
  filter: {
    open: "Offen",
    done: "Erledigt",
    overdue: "Überfällig",
  },
  tasks: "Aufgaben",
  count: "{{count}} Aufgaben",
  field: {
    description: "Beschreibung",
  },
  noDescription: "Keine Beschreibung",
} satisfies LocaleTranslation<typeof taskJa, "de">;
