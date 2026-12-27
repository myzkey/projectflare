import type { LocaleTranslation } from "@/shared/i18n";
import type { onboardingPageJa } from "../ja";

export default {
  progress: "Paso {{step}} de {{total}}",
  organizationTitle: "Te damos la bienvenida a ProjectFlare",
  organizationHelp:
    "Primero, ponle nombre a la organización de tu equipo y a ti. Puedes cambiar ambos más tarde en la configuración.",
  language: "Idioma / Language",
  languageHelp: "El idioma de la app en este navegador. Puedes cambiarlo más tarde en la configuración personal.",
  organizationName: "Nombre de la organización",
  organizationPlaceholder: "p. ej., Acme S.A.",
  yourName: "Tu nombre visible",
  yourNameHelp: "Se muestra en las tareas que tienes asignadas y en tus comentarios.",
  sampleTitle: "El proyecto de ejemplo",
  sampleHelp: "“{{name}}” tiene tareas, un diagrama de Gantt y páginas wiki de ejemplo.",
  sampleChoice: "¿Qué hacemos con el ejemplo?",
  keepSample: "Conservarlo para probar (puedes eliminarlo más tarde)",
  removeSample: "Eliminarlo y empezar desde cero",
  projectTitle: "Crea tu primer proyecto",
  projectHelp:
    "Donde se reúne el trabajo de tu equipo. Basta con un nombre; las fechas y los miembros pueden venir después.",
  projectName: "Nombre del proyecto",
  projectPlaceholder: "p. ej., Rediseño del sitio web",
  inviteTitle: "Invita a tu equipo",
  inviteHelp:
    "Invita por correo a las personas con las que trabajas. También puedes invitar más tarde desde Configuración de la organización → Invitaciones.",
  invitedSoFar: "Invitados ({{count}}): {{emails}}",
  unsentInvite:
    "Aún no se ha invitado a la dirección que has escrito. Pulsa “Enviar invitación” o bórrala para continuar.",
  next: "Siguiente",
  back: "Atrás",
  skip: "Omitir",
  finish: "Empezar",
  saving: "Guardando…",
  failed: "No se ha podido guardar: {{message}}",
} satisfies LocaleTranslation<typeof onboardingPageJa, "es-ES">;
