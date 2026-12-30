// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createI18n, type Locale } from "@/shared/i18n";
import { loadLanguage } from "@/shared/i18n/create-i18n";
import { taskNs } from "@/entities/task/i18n";
import { filterTasksNs } from "@/features/filter-tasks/i18n";
import { manageAutomationsNs } from "@/features/manage-automations/i18n";
import { manageRecurrencesNs } from "@/features/manage-recurrences/i18n";
import { describeRule } from "@/features/manage-recurrences/model/rules";

import { myTasksNs } from "@/pages/my-tasks/i18n";

import { pluginsNs } from "@/pages/plugins/i18n";
import { bulkEditTasksNs } from "@/features/bulk-edit-tasks/i18n";
import { layoutNs } from "@/widgets/app-layout/i18n";

const namespaces = [
  pluginsNs,
  bulkEditTasksNs,
  layoutNs,
  myTasksNs,
  taskNs,
  filterTasksNs,
  manageAutomationsNs,
  manageRecurrencesNs,
];
async function language(locale: Locale) {
  const instance = createI18n(namespaces, locale);
  await loadLanguage(instance, locale);
  return instance;
}

describe("localized language regressions", () => {
  it("uses singular task and day labels", async () => {
    const en = await language("en");
    expect(en.t("showResults", { ns: "filterTasks", count: 1 })).toBe("Show 1 task");
    expect(en.t("showResults", { ns: "filterTasks", count: 2 })).toBe("Show 2 tasks");
    expect(en.t("daysLater", { ns: "manageAutomations", count: 1 })).toBe("In 1 day");
    const fr = await language("fr");
    expect(fr.t("showSubtasks", { ns: "task", count: 1 })).toBe("Afficher 1 sous-tâche");
    const pl = await language("pl");
    expect(pl.t("daysLater", { ns: "manageAutomations", count: 1 })).toBe("Za 1 dzień");
  });

  it("uses a plural label for zero Brazilian Portuguese tasks", async () => {
    const pt = await language("pt-BR");
    expect(pt.t("count", { ns: "myTasks", count: 0 })).toBe("0 tarefas");
    expect(pt.t("count", { ns: "myTasks", count: 1 })).toBe("1 tarefa");
  });

  it("selects a grammatical KPI unit without repeating the number", async () => {
    const en = await language("en");
    expect(en.t("tasksUnit", { ns: "myTasks", count: 1 })).toBe("task");
    expect(en.t("tasksUnit", { ns: "myTasks", count: 2 })).toBe("tasks");
    const pt = await language("pt-BR");
    expect(pt.t("tasksUnit", { ns: "myTasks", count: 0 })).toBe("tarefas");
    expect(pt.t("tasksUnit", { ns: "myTasks", count: 1 })).toBe("tarefa");
  });

  it("pluralizes translated adjectives even when English does not change", async () => {
    const es = await language("es-419");
    expect(es.t("enabledCount", { ns: "plugins", count: 1 })).toBe("1 habilitado");
    expect(es.t("enabledCount", { ns: "plugins", count: 2 })).toBe("2 habilitados");
    expect(es.t("selected", { ns: "bulkEditTasks", count: 1 })).toBe("1 seleccionada");
    const pt = await language("pt-BR");
    expect(pt.t("openCount", { ns: "layout", count: 0 })).toBe("0 abertas");
    expect(pt.t("openCount", { ns: "layout", count: 1 })).toBe("1 aberta");
  });

  it.each([
    ["ar", 1, 5, "شهريًا: يوم الجمعة الأول"],
    ["fa", 1, 1, "هر ماه در دوشنبهٔ اول"],
    ["en", 1, 1, "Monthly on the 1st Monday"],
    ["fr", 1, 1, "Chaque mois le 1er lundi"],
    ["pt-BR", 2, 6, "Mensalmente: 2º sábado"],
    ["pt-BR", -1, 7, "Mensalmente: último domingo"],
    ["pt-BR", 2, 1, "Mensalmente: 2ª segunda-feira"],
    ["pl", 1, 1, "Co miesiąc: pierwszy poniedziałek"],
    ["pl", -1, 7, "Co miesiąc: ostatnia niedziela"],
  ] as const)("describes the weekday occurrence in %s", async (locale, week, weekday, expected) => {
    const instance = await language(locale);
    expect(
      describeRule(
        { version: 1, freq: "monthly", interval: 1, week, weekday },
        (key, values) => instance.t(key, { ns: "manageRecurrences", ...values }),
        locale,
      ),
    ).toBe(expected);
  });

  it("writes a Polish recurrence's interval in the form its number takes", async () => {
    const pl = await language("pl");
    const unit = (key: string, count: number) => pl.t(`form.${key}`, { ns: "manageRecurrences", count });
    // 1: singular; 2 to 4 (and 22 to 24): "few"; 5 and up, and 12 to 14: "many".
    expect([1, 2, 4, 5, 12, 22].map((count) => unit("intervalWeekly", count))).toEqual([
      "tydzień",
      "tygodnie",
      "tygodnie",
      "tygodni",
      "tygodni",
      "tygodnie",
    ]);
    expect([1, 2, 4, 5, 12, 22].map((count) => unit("intervalMonthly", count))).toEqual([
      "miesiąc",
      "miesiące",
      "miesiące",
      "miesięcy",
      "miesięcy",
      "miesiące",
    ]);
    expect([1, 2, 5].map((count) => unit("intervalDaily", count))).toEqual(["dzień", "dni", "dni"]);
  });
});
