import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "Plantilla",
  blank: "En blanco",
  minutes: {
    name: "Acta de reunión",
    title: "Acta de reunión {{date}}",
    body: "## Cuándo y quiénes\n\n- Fecha: {{date}}\n- Asistentes:\n\n## Orden del día\n\n1. \n\n## Decisiones\n\n- \n\n## Tareas pendientes\n\n- [ ] Responsable: Fecha límite:\n\n## Notas\n\n",
  },
  adr: {
    name: "ADR (registro de decisión)",
    title: "ADR: ",
    body: "## Estado\n\nPropuesto ({{date}})\n\n## Contexto\n\nCuál es el problema y por qué hay que decidir ahora.\n\n## Decisión\n\nQué vamos a hacer.\n\n## Opciones consideradas\n\n- Opción A:\n- Opción B:\n\n## Consecuencias\n\nQué mejora, qué empeora y cuándo revisar esto.\n",
  },
  procedure: {
    name: "Procedimiento",
    title: "Cómo: ",
    body: "## Propósito\n\nQué se logra con este procedimiento.\n\n## Quién y qué se necesita\n\n- Para:\n- Accesos y herramientas:\n\n## Pasos\n\n1. \n2. \n3. \n\n## Comprobación\n\nCómo saber que funcionó.\n\n## Si algo sale mal\n\n- \n",
  },
  retrospective: {
    name: "Retrospectiva",
    title: "Retrospectiva {{date}}",
    body: "## Período\n\n\n## Qué salió bien\n\n- \n\n## Qué no salió bien\n\n- \n\n## Qué probaremos la próxima vez\n\n- [ ] \n",
  },
  spec: {
    name: "Especificación",
    title: "Especificación: ",
    body: "## Resumen\n\nQué estamos construyendo, en una frase.\n\n## Contexto y objetivos\n\n\n## Requisitos\n\n- \n\n## Fuera del alcance\n\n- \n\n## Pantallas y API\n\n\n## Criterios de aceptación\n\n- [ ] \n\n## Preguntas abiertas\n\n- \n",
  },
  incident: {
    name: "Informe de incidente",
    title: "Incidente {{date}}: ",
    body: "## Resumen\n\nQué pasó y a quién afectó.\n\n## Cronología\n\n- {{date}} hh:mm inicio\n- hh:mm detección\n- hh:mm resolución\n\n## Causa\n\n\n## Respuesta\n\n\n## Prevención\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "es-419">;
