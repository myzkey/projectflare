import type { LocaleTranslation } from "@/shared/i18n";
import type { manageVersionReportJa } from "../ja";

export default {
  title: "Informe de versión",
  help: "Opcional. Indica al mantenedor de ProjectFlare qué versión ejecuta esta instalación, para planificar el soporte y las correcciones de seguridad. No se envía nada hasta que un administrador lo activa. Es independiente de la comprobación de actualizaciones.",
  notAvailable:
    "Solo los propietarios y administradores de la organización configurada primero pueden ver este ajuste.",
  managed:
    "Tu proveedor gestiona esta instalación y ya conoce su versión. Desde aquí no se envía ningún informe de versión.",
  loadFailed:
    "No se pudo cargar la configuración del informe de versión. Vuelve a cargar la página para intentarlo de nuevo.",
  switchLabel: "Enviar el informe de versión",
  stateOn: "Activado. Se envía un informe aproximadamente una vez al día.",
  stateBlocked: "Activado, pero ahora mismo no se envía nada.",
  stateOff: "Desactivado. No se envía nada.",
  stateUnchosen: "Nadie ha elegido todavía, así que está desactivado. No se envía nada.",
  blocked: {
    forcedOff:
      "Esta instalación fuerza la desactivación del informe con la variable VERSION_REPORT. No se envía nada y no se puede activar desde aquí.",
    noDestination:
      "No hay ningún destino configurado (variable VERSION_REPORT_URL), así que no se puede enviar nada. El informe no se puede activar hasta que haya uno.",
    invalidDestination:
      "El destino indicado en VERSION_REPORT_URL no es una dirección https simple, así que no se envía nada y el informe no se puede activar.",
    build:
      "Este despliegue no tiene un identificador de compilación oficial (12 caracteres hexadecimales), así que no se envía nada y el informe no se puede activar. Despliega con el script de despliegue oficial.",
    unreportable:
      "El campo {{field}} de este despliegue no tiene una forma que el informe pueda transmitir, así que no se envía nada y el informe no se puede activar.",
  },
  whatLabel: "Qué se envía",
  whatValue:
    "Solo los seis campos que se muestran abajo. Ningún nombre, dirección de correo, URL, recuento ni contenido de tareas o de la wiki.",
  destinationLabel: "Destino",
  destinationNone: "Sin configurar",
  frequencyLabel: "Frecuencia",
  frequencyValue: "Aproximadamente una vez cada 24 horas",
  retentionLabel: "Cuánto tiempo se conserva",
  retentionValue:
    "Se elimina 60 días después del último informe. La base de datos del receptor aún puede restaurar un registro eliminado durante un máximo de 30 días más.",
  stopLabel: "Cómo detenerlo",
  stopValue:
    "Desactívalo aquí en cualquier momento: desde ese instante no se envía nada. Poner la variable VERSION_REPORT en off también lo detiene.",
  payloadLabel: "Lo que envía esta instalación",
  idPlaceholder: "identificador aleatorio, creado al activarlo",
  idLabel: "Identificador de la instancia",
  idHelp:
    "Un identificador aleatorio que no se obtiene de ningún dato tuyo, de tu organización ni de tu servidor. Sigue siendo el mismo si desactivas el informe y lo vuelves a activar.",
  newId: "Crear un identificador nuevo",
  newIdDone: "Se creó un identificador nuevo.",
  lastLabel: "Último intento",
  nextLabel: "Próximo informe",
  result: {
    sent: "Recibido",
    rejected: "Rechazado por el receptor",
    redirected: "No enviado: el destino respondió con una redirección",
    rateLimited: "El receptor pidió esperar",
    unavailable: "El receptor no estaba disponible",
    unreachable: "No se pudo contactar con el receptor",
  },
  turnedOn: "El informe de versión está activado.",
  turnedOff: "El informe de versión está desactivado. Ya no se envía nada.",
  saveFailed: "No se pudo guardar. Inténtalo de nuevo.",
  details: "Detalles en la documentación",
  onboardingTitle: "¿Compartir la versión en uso?",
  onboardingHelp:
    "ProjectFlare puede indicar a su mantenedor qué versión ejecuta esta instalación. Es opcional y sigue desactivado mientras no elijas enviarlo. Puedes cambiarlo en cualquier momento en Configuración → Sistema.",
  choiceLabel: "Informe de versión",
  choiceSend: "Enviar el informe de versión",
  choiceKeepOff: "No enviar",
} satisfies LocaleTranslation<typeof manageVersionReportJa, "es-419">;
