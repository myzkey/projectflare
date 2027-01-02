import type { LocaleTranslation } from "@/shared/i18n";
import type { manageVersionReportJa } from "../ja";

export default {
  title: "Relatório de versão",
  help: "Opcional. Informa ao mantenedor do ProjectFlare qual versão esta instalação executa, para planejar o suporte e as correções de segurança. Nada é enviado até que um administrador ative. É separado da verificação de atualizações.",
  notAvailable:
    "Somente proprietários e administradores da organização configurada primeiro podem ver esta configuração.",
  managed: "Seu provedor opera esta instalação e já conhece a versão dela. Nenhum relatório de versão é enviado daqui.",
  loadFailed:
    "Não foi possível carregar as configurações do relatório de versão. Recarregue a página para tentar de novo.",
  switchLabel: "Enviar o relatório de versão",
  stateOn: "Ativado. Um relatório é enviado cerca de uma vez por dia.",
  stateBlocked: "Ativado, mas nada é enviado no momento.",
  stateOff: "Desativado. Nada é enviado.",
  stateUnchosen: "Ninguém escolheu ainda, então está desativado. Nada é enviado.",
  blocked: {
    forcedOff:
      "Esta instalação força a desativação do relatório com a variável VERSION_REPORT. Nada é enviado, e ele não pode ser ativado aqui.",
    noDestination:
      "Nenhum destino está configurado (variável VERSION_REPORT_URL), então nada pode ser enviado. O relatório só poderá ser ativado quando houver um destino.",
    invalidDestination:
      "O destino em VERSION_REPORT_URL não é um endereço https simples, então nada é enviado e o relatório não pode ser ativado.",
    build:
      "Esta implantação não tem um ID de build oficial (12 caracteres hexadecimais), então nada é enviado e o relatório não pode ser ativado. Implante com o script de implantação oficial.",
    unreportable:
      "O campo {{field}} desta implantação não está em uma forma que o relatório possa transmitir, então nada é enviado e o relatório não pode ser ativado.",
  },
  whatLabel: "O que é enviado",
  whatValue:
    "Somente os seis campos mostrados abaixo. Nenhum nome, endereço de e-mail, URL, contagem ou conteúdo de tarefas e da wiki.",
  destinationLabel: "Destino",
  destinationNone: "Não configurado",
  frequencyLabel: "Frequência",
  frequencyValue: "Cerca de uma vez a cada 24 horas",
  retentionLabel: "Por quanto tempo é mantido",
  retentionValue:
    "Excluído 60 dias após o último relatório. O banco de dados do receptor ainda pode restaurar um registro excluído por até mais 30 dias.",
  stopLabel: "Como parar",
  stopValue:
    "Desative aqui a qualquer momento: nada mais é enviado a partir desse instante. Definir a variável VERSION_REPORT como off também o interrompe.",
  payloadLabel: "O que esta instalação envia",
  idPlaceholder: "ID aleatório, criado ao ativar",
  idLabel: "ID da instância",
  idHelp:
    "Um ID aleatório, que não é formado a partir de nenhuma informação sobre você, sua organização ou seu servidor. Ele continua o mesmo se você desativar o relatório e ativá-lo de novo.",
  newId: "Criar um novo ID",
  newIdDone: "Um novo ID foi criado.",
  lastLabel: "Última tentativa",
  nextLabel: "Próximo relatório",
  result: {
    sent: "Recebido",
    rejected: "Recusado pelo receptor",
    redirected: "Não enviado: o destino respondeu com um redirecionamento",
    rateLimited: "O receptor pediu para aguardar",
    unavailable: "O receptor não estava disponível",
    unreachable: "Não foi possível alcançar o receptor",
  },
  turnedOn: "O relatório de versão está ativado.",
  turnedOff: "O relatório de versão está desativado. Nada mais é enviado.",
  saveFailed: "Não foi possível salvar. Tente de novo.",
  details: "Detalhes na documentação",
  onboardingTitle: "Compartilhar a versão em uso?",
  onboardingHelp:
    "O ProjectFlare pode informar ao seu mantenedor qual versão esta instalação executa. É opcional e continua desativado enquanto você não escolher enviar. Você pode mudar isso a qualquer momento em Configurações → Sistema.",
  choiceLabel: "Relatório de versão",
  choiceSend: "Enviar o relatório de versão",
  choiceKeepOff: "Não enviar",
} satisfies LocaleTranslation<typeof manageVersionReportJa, "pt-BR">;
