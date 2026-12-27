import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "Modelo",
  blank: "Em branco",
  minutes: {
    name: "Ata de reunião",
    title: "Ata de reunião {{date}}",
    body: "## Quando e quem\n\n- Data: {{date}}\n- Participantes:\n\n## Pauta\n\n1. \n\n## Decisões\n\n- \n\n## Ações\n\n- [ ] Responsável: Prazo:\n\n## Notas\n\n",
  },
  adr: {
    name: "ADR (registro de decisão)",
    title: "Decisão (ADR): ",
    body: "## Status\n\nProposto ({{date}})\n\n## Contexto\n\nQual é o problema e por que ele precisa de uma decisão agora.\n\n## Decisão\n\nO que vamos fazer.\n\n## Opções consideradas\n\n- Opção A:\n- Opção B:\n\n## Consequências\n\nO que melhora, o que piora e quando rever esta decisão.\n",
  },
  procedure: {
    name: "Procedimento",
    title: "Como: ",
    body: "## Objetivo\n\nO que este procedimento realiza.\n\n## Para quem e o que é preciso\n\n- Para:\n- Acessos e ferramentas:\n\n## Passos\n\n1. \n2. \n3. \n\n## Verificação\n\nComo saber se funcionou.\n\n## Se algo der errado\n\n- \n",
  },
  retrospective: {
    name: "Retrospectiva",
    title: "Retrospectiva {{date}}",
    body: "## Período\n\n\n## O que deu certo\n\n- \n\n## O que não deu\n\n- \n\n## O que vamos tentar a seguir\n\n- [ ] \n",
  },
  spec: {
    name: "Especificação",
    title: "Especificação: ",
    body: "## Resumo\n\nO que estamos construindo, em uma frase.\n\n## Contexto e objetivos\n\n\n## Requisitos\n\n- \n\n## Fora do escopo\n\n- \n\n## Telas e API\n\n\n## Critérios de aceitação\n\n- [ ] \n\n## Questões em aberto\n\n- \n",
  },
  incident: {
    name: "Relatório de incidente",
    title: "Incidente {{date}}: ",
    body: "## Resumo\n\nO que aconteceu e quem foi afetado.\n\n## Linha do tempo\n\n- {{date}} hh:mm início\n- hh:mm detecção\n- hh:mm resolução\n\n## Causa\n\n\n## Resposta\n\n\n## Prevenção\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "pt-BR">;
