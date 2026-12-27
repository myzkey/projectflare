import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "Opuść",
  leaveConfirm: "Opuścić {{name}}? Nie otworzysz jej projektów, dopóki ktoś znów cię nie zaprosi.",
  leaveLastOwner: "Jesteś jedynym właścicielem organizacji. Najpierw uczyń właścicielem kogoś innego.",
} satisfies LocaleTranslation<typeof accountJa, "pl">;
