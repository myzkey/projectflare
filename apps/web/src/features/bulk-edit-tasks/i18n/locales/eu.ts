import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "Hautatu “{{title}}”",
  selectAll: "Hautatu erakutsitako zeregin guztiak",
  bar: "Aldatu hautatutako zereginak",
  selected: "{{count}} hautatuta",
  clear: "Garbitu hautapena",
  status: "Egoera",
  priority: "Lehentasuna",
  assignee: "Arduraduna",
  due: "Epemuga",
  choose: "Aldatu…",
  updated: "{{count}} zeregin eguneratu dira",
  updated_one: "Zeregin bat eguneratu da",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "eu">;
