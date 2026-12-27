import type { OtherLocaleTranslations } from "@/shared/i18n";
import type { manageRecurrencesJa } from "./ja";

/** Locales besides ja and en: only what they translate; the rest falls back to English (errors: as in common's apiErrors). */
export const manageRecurrencesOtherLocales = {
  ar: {
    errors: {
      recurrence_limit_reached: "يحتوي هذا المشروع بالفعل على الحد الأقصى من المهام المتكررة. احذف واحدة أولًا.",
    },
  },
  de: {
    errors: {
      recurrence_limit_reached:
        "Dieses Projekt hat bereits die maximale Anzahl an wiederkehrenden Aufgaben. Lösche zuerst eine.",
    },
  },
  "es-419": {
    errors: {
      recurrence_limit_reached: "Este proyecto ya tiene el número máximo de tareas recurrentes. Elimina una primero.",
    },
  },
  "es-ES": {
    errors: {
      recurrence_limit_reached: "Este proyecto ya tiene el número máximo de tareas recurrentes. Elimina una primero.",
    },
  },
  eu: {
    errors: {
      recurrence_limit_reached:
        "Proiektu honek izan dezakeen zeregin errepikakor kopuru handiena du jada. Ezabatu bat lehenik.",
    },
  },
  fa: {
    errors: {
      recurrence_limit_reached: "این پروژه هم‌اکنون بیشترین تعداد وظیفهٔ تکراری مجاز را دارد. ابتدا یکی را حذف کنید.",
    },
  },
  fr: {
    errors: {
      recurrence_limit_reached: "Ce projet a déjà le nombre maximal de tâches récurrentes. Supprimez-en une d’abord.",
    },
  },
  id: {
    errors: {
      recurrence_limit_reached:
        "Proyek ini sudah memiliki jumlah tugas berulang maksimum. Hapus salah satu terlebih dahulu.",
    },
  },
  ko: {
    errors: {
      recurrence_limit_reached: "이 프로젝트의 반복 작업 수가 한도에 도달했습니다. 먼저 하나를 삭제하세요.",
    },
  },
  nb: {
    errors: {
      recurrence_limit_reached:
        "Dette prosjektet har allerede så mange gjentakende oppgaver som det kan ha. Slett én først.",
    },
  },
  pl: {
    errors: {
      recurrence_limit_reached: "Ten projekt ma już maksymalną liczbę zadań cyklicznych. Najpierw usuń jedno.",
    },
  },
  "pt-BR": {
    errors: {
      recurrence_limit_reached: "Este projeto já tem o número máximo de tarefas recorrentes. Exclua uma primeiro.",
    },
  },
  th: {
    errors: {
      recurrence_limit_reached: "โปรเจกต์นี้มีงานที่เกิดซ้ำครบจำนวนสูงสุดแล้ว ลบออกหนึ่งรายการก่อน",
    },
  },
  "zh-CN": {
    errors: {
      recurrence_limit_reached: "此项目的重复任务数量已达上限。请先删除一个。",
    },
  },
  "zh-TW": {
    errors: {
      recurrence_limit_reached: "此專案的重複任務數量已達上限。請先刪除一個。",
    },
  },
} as const satisfies OtherLocaleTranslations<typeof manageRecurrencesJa>;
