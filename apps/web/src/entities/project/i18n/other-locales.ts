import type { OtherLocaleTranslations } from "@/shared/i18n";
import type { projectJa } from "./ja";

/** Locales besides ja and en: only what they translate; the rest falls back to English. */
export const projectOtherLocales = {
  ar: {
    fallbackDescription: "المهام والملاحظات والويب هوكس وإشارات التسليم في Worker واحد.",
    name: "اسم المشروع الجديد",
    description: "وصف قصير",
    create: "إضافة مشروع",
  },
  de: {
    fallbackDescription: "Aufgaben, Notizen, Webhooks und Delivery-Signale in einem Worker.",
    name: "Neuer Projektname",
    description: "Kurzbeschreibung",
    create: "Projekt hinzufügen",
  },
  "es-419": {
    fallbackDescription: "Tareas, notas, webhooks y señales de entrega en un solo Worker.",
    name: "Nombre del nuevo proyecto",
    description: "Descripción corta",
    create: "Agregar proyecto",
  },
  "es-ES": {
    fallbackDescription: "Tareas, notas, webhooks y señales de entrega en un único Worker.",
    name: "Nombre del nuevo proyecto",
    description: "Descripción breve",
    create: "Añadir proyecto",
  },
  eu: {
    fallbackDescription: "Zereginak, oharrak, webhook-ak eta entrega-seinaleak Worker bakarrean.",
    name: "Proiektu berriaren izena",
    description: "Deskribapen laburra",
    create: "Gehitu proiektua",
  },
  fa: {
    fallbackDescription: "وظایف، یادداشت‌ها، وب‌هوک‌ها و سیگنال‌های تحویل در یک Worker.",
    name: "نام پروژه جدید",
    description: "توضیح کوتاه",
    create: "افزودن پروژه",
  },
  fr: {
    fallbackDescription: "Tâches, notes, webhooks et signaux de livraison dans un seul Worker.",
    name: "Nom du nouveau projet",
    description: "Description courte",
    create: "Ajouter un projet",
  },
  id: {
    fallbackDescription: "Tugas, catatan, webhook, dan sinyal delivery dalam satu Worker.",
    name: "Nama proyek baru",
    description: "Deskripsi singkat",
    create: "Tambah proyek",
  },
  ko: {
    fallbackDescription: "작업, 노트, 웹훅, 전달 신호를 하나의 Worker에 모읍니다.",
    name: "새 프로젝트 이름",
    description: "짧은 설명",
    create: "프로젝트 추가",
  },
  nb: {
    fallbackDescription: "Oppgaver, notater, webhooks og leveransesignaler i én Worker.",
    name: "Nytt prosjektnavn",
    description: "Kort beskrivelse",
    create: "Legg til prosjekt",
  },
  pl: {
    fallbackDescription: "Zadania, notatki, webhooki i sygnały dostaw w jednym Workerze.",
    name: "Nazwa nowego projektu",
    description: "Krótki opis",
    create: "Dodaj projekt",
  },
  pseudo: {
    fallbackDescription: "[!! Tasks, notes, webhooks, and delivery signals in one Worker. !!]",
    name: "[!! New project name !!]",
    description: "[!! Short description !!]",
    create: "[!! Add project !!]",
  },
  "pt-BR": {
    fallbackDescription: "Tarefas, notas, webhooks e sinais de entrega em um único Worker.",
    name: "Nome do novo projeto",
    description: "Descrição curta",
    create: "Adicionar projeto",
  },
  th: {
    fallbackDescription: "งาน โน้ต เว็บฮุค และสัญญาณการส่งมอบใน Worker เดียว",
    name: "ชื่อโปรเจกต์ใหม่",
    description: "คำอธิบายสั้น",
    create: "เพิ่มโปรเจกต์",
  },
  "zh-CN": {
    fallbackDescription: "在一个 Worker 中管理任务、笔记、Webhook 和交付信号。",
    name: "新项目名称",
    description: "简短描述",
    create: "添加项目",
  },
  "zh-TW": {
    fallbackDescription: "在一個 Worker 中管理任務、筆記、Webhook 與交付訊號。",
    name: "新專案名稱",
    description: "簡短描述",
    create: "新增專案",
  },
} satisfies OtherLocaleTranslations<typeof projectJa>;
