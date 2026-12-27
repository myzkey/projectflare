import type { OtherLocaleTranslations } from "@/shared/i18n";
import type { projectJa } from "./ja";

/** Locales besides ja and en: only what they translate; the rest falls back to English. */
export const projectOtherLocales = {
  ar: {
    name: "اسم المشروع",
    description: "الوصف",
    create: "إنشاء مشروع",
  },
  de: {
    name: "Projektname",
    description: "Beschreibung",
    create: "Projekt erstellen",
  },
  "es-419": {
    name: "Nombre del proyecto",
    description: "Descripción",
    create: "Crear proyecto",
  },
  "es-ES": {
    name: "Nombre del proyecto",
    description: "Descripción",
    create: "Crear proyecto",
  },
  eu: {
    name: "Proiektuaren izena",
    description: "Deskribapena",
    create: "Sortu proiektua",
  },
  fa: {
    name: "نام پروژه",
    description: "توضیح",
    create: "ایجاد پروژه",
  },
  fr: {
    name: "Nom du projet",
    description: "Description",
    create: "Créer le projet",
  },
  id: {
    name: "Nama proyek",
    description: "Deskripsi",
    create: "Buat proyek",
  },
  ko: {
    name: "프로젝트 이름",
    description: "설명",
    create: "프로젝트 만들기",
  },
  nb: {
    name: "Prosjektnavn",
    description: "Beskrivelse",
    create: "Opprett prosjekt",
  },
  pl: {
    name: "Nazwa projektu",
    description: "Opis",
    create: "Utwórz projekt",
  },
  "pt-BR": {
    name: "Nome do projeto",
    description: "Descrição",
    create: "Criar projeto",
  },
  th: {
    name: "ชื่อโปรเจกต์",
    description: "คำอธิบาย",
    create: "สร้างโปรเจกต์",
  },
  "zh-CN": {
    name: "项目名称",
    description: "描述",
    create: "创建项目",
  },
  "zh-TW": {
    name: "專案名稱",
    description: "描述",
    create: "建立專案",
  },
} satisfies OtherLocaleTranslations<typeof projectJa>;
