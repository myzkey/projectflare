import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "Modèle",
  blank: "Vide",
  minutes: {
    name: "Compte rendu de réunion",
    title: "Compte rendu {{date}}",
    body: "## Date et participants\n\n- Date : {{date}}\n- Participants :\n\n## Ordre du jour\n\n1. \n\n## Décisions\n\n- \n\n## Actions\n\n- [ ] Responsable : Échéance :\n\n## Notes\n\n",
  },
  adr: {
    name: "ADR (décision d’architecture)",
    title: "ADR : ",
    body: "## Statut\n\nProposé ({{date}})\n\n## Contexte\n\nQuel est le problème, et pourquoi faut-il décider maintenant.\n\n## Décision\n\nCe que nous allons faire.\n\n## Options envisagées\n\n- Option A :\n- Option B :\n\n## Conséquences\n\nCe qui s’améliore, ce qui se dégrade, et quand revoir cette décision.\n",
  },
  procedure: {
    name: "Procédure",
    title: "Procédure : ",
    body: "## Objectif\n\nCe que cette procédure permet de faire.\n\n## Public et prérequis\n\n- Pour :\n- Accès et outils :\n\n## Étapes\n\n1. \n2. \n3. \n\n## Vérification\n\nComment savoir que cela a fonctionné.\n\n## En cas de problème\n\n- \n",
  },
  retrospective: {
    name: "Rétrospective",
    title: "Rétrospective {{date}}",
    body: "## Période\n\n\n## Ce qui a bien fonctionné\n\n- \n\n## Ce qui n’a pas fonctionné\n\n- \n\n## Ce que nous essaierons ensuite\n\n- [ ] \n",
  },
  spec: {
    name: "Spécification",
    title: "Spécification : ",
    body: "## Résumé\n\nCe que nous construisons, en une phrase.\n\n## Contexte et objectifs\n\n\n## Exigences\n\n- \n\n## Hors périmètre\n\n- \n\n## Écrans et API\n\n\n## Critères d’acceptation\n\n- [ ] \n\n## Questions ouvertes\n\n- \n",
  },
  incident: {
    name: "Rapport d’incident",
    title: "Incident {{date}} : ",
    body: "## Résumé\n\nCe qui s’est passé et qui a été affecté.\n\n## Chronologie\n\n- {{date}} hh:mm début\n- hh:mm détection\n- hh:mm résolution\n\n## Cause\n\n\n## Réponse\n\n\n## Prévention\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "fr">;
