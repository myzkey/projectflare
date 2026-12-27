import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "Configuración del proyecto",
  general: "Detalles",
  help: "La descripción y el período se muestran en Acerca de este proyecto, en el resumen.",
  icon: "Ícono",
  color: "Color",
  none: "Ninguno",
  colors: {
    blue: "Azul",
    teal: "Verde azulado",
    violet: "Violeta",
    amber: "Ámbar",
    rose: "Rosa",
    green: "Verde",
  },
  otherIcon: "Otro emoji",
  otherIconHelp: "Escribe o pega un emoji que no esté en la lista.",
  iconRule: "Elige un solo emoji para el ícono.",
  key: "Clave",
  keyHelp:
    "El inicio de los ID de sus tareas ({{example}}): de 2 a 6 letras o dígitos, empezando por una letra, única en la organización.",
  keyChangeWarning:
    "Una clave nueva cambia el ID de todas las tareas de este proyecto a {{key}}-1, etc. Los enlaces y notas con los ID anteriores ya no las encontrarán.",
  keyRule: "Usa de 2 a 6 letras o dígitos, empezando por una letra.",
  keyTaken: "Otro proyecto usa esta clave.",
  failed: "No se pudo guardar: {{message}}",
  periodRule: "La fecha de fin debe ser igual o posterior a la fecha de inicio.",
  saved: "Proyecto actualizado.",
  adminsOnly: "Solo los administradores del proyecto pueden editarlo.",
} satisfies LocaleTranslation<typeof editProjectJa, "es-419">;
