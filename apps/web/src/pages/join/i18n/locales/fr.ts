import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "Rejoindre {{workspace}}",
  invitedBy: "{{name}} vous a invité.",
  details: "Vous rejoignez l’organisation en tant que {{email}} avec le rôle {{role}}.",
  project: "Vous rejoignez le projet « {{name}} » en tant que {{role}}.",
  accept: "Accepter l’invitation",
  joined: "Vous avez rejoint l’organisation.",
  open: "Ouvrir",
  accepting: "Connexion à l’organisation…",
  invalid: "Cette invitation ne peut pas être utilisée",
  invalidHelp:
    "Elle a expiré, a été révoquée ou a déjà été utilisée. Demandez à la personne qui vous a invité de vous la renvoyer.",
  mismatch: "Cette invitation est destinée à {{email}}. Connectez-vous avec cette adresse e-mail.",
  signedInAs: "Connecté en tant que {{email}}",
  noAccessTitle: "Vous ne faites encore partie d’aucune organisation",
  noAccessHelp:
    "ProjectFlare fonctionne sur invitation uniquement. Demandez à un administrateur de l’organisation d’inviter cette adresse e-mail, puis rouvrez la page pour la rejoindre.",
  reload: "Recharger",
  setupTitle: "Configurez Cloudflare Access",
  setupHelp:
    "Le déploiement est terminé. ProjectFlare fonctionne derrière Cloudflare Access, qui lui indique qui se connecte. Tant qu’il n’est pas configuré, personne ne peut se connecter.",
  setupAccessApp:
    "Dans le tableau de bord Cloudflare, ouvrez Zero Trust → Access → Applications, ajoutez une application auto-hébergée pour {{host}} et attribuez-lui une politique qui autorise votre équipe (par exemple votre domaine de messagerie).",
  setupVariables:
    "Dans Workers & Pages → ce Worker → Settings → Variables and Secrets, ajoutez ACCESS_TEAM_DOMAIN (p. ex. acme.cloudflareaccess.com) et ACCESS_AUD (l’Application Audience (AUD) Tag de l’application).",
  setupSignIn:
    "Rechargez cette page et connectez-vous. La première personne qui se connecte devient propriétaire de l’organisation.",
  setupGuide: "Ouvrir le guide de configuration",
} satisfies LocaleTranslation<typeof joinJa, "fr">;
