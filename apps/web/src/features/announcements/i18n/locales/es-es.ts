import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "Anuncios de los administradores de tu organización y las novedades de ProjectFlare.",
  list: "Anuncios",
  empty: "Aún no hay anuncios.",
  unread: "No leídos",
  justNow: "Justo ahora",
  markRead: "Marcar como leído",
  markAllRead: "Marcar todos como leídos",
  releaseTitle: "ProjectFlare se ha actualizado a {{tag}}",
  releaseAvailableTitle: "Ya está disponible ProjectFlare {{tag}}",
  releaseAvailableHelp: "Actualiza desde la pestaña Sistema de la configuración de la organización.",
  openUpdates: "Abrir actualizaciones",
  releaseNotes: "Notas de la versión",
  system: "ProjectFlare",
  compose: "Escribir un anuncio",
  composeTitle: "Escribir un anuncio",
  composeHelp: "Todos los miembros de la organización lo reciben en Anuncios.",
  title: "Título",
  titlePlaceholder: "p. ej., Mantenimiento la noche del 28 de diciembre",
  body: "Detalles (opcional)",
  post: "Publicar",
  cancel: "Cancelar",
  delete: "Eliminar",
  deleteConfirm: "¿Eliminar este anuncio?",
  failed: "No se ha podido guardar: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "es-ES">;
