import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "Général",
    members: "Membres",
    invitations: "Invitations",
    system: "Système",
    emoji: "Tampons",
  },
  general: "Organisation",
  name: "Nom de l’organisation",
  saved: "Organisation enregistrée.",
  members: "Membres de l’organisation",
  membersHelp:
    "Les propriétaires et les administrateurs gèrent tous les projets. Les membres ne voient que les projets auxquels ils sont ajoutés dans l’onglet Membres d’un projet.",
  removeConfirm: "Retirer {{name}} de l’organisation ? La personne quitte aussi tous les projets.",
  removed: "{{name}} a été retiré de l’organisation.",
  invitations: "Invitations en attente",
  noInvitations: "Aucune invitation en attente.",
  invitedBy: "Invité par {{name}}",
  expires: "Valable jusqu’au {{date}}",
  project: "Projet : {{name}} ({{role}})",
  resend: "Renvoyer",
  resent: "Invitation renvoyée.",
  resentLink: "Aucun e-mail n’a été envoyé. Un nouveau lien a été copié.",
  revoke: "Révoquer",
  revoked: "Invitation révoquée.",
  readOnly: "Seuls les propriétaires et les administrateurs peuvent modifier les paramètres de l’organisation.",
} satisfies LocaleTranslation<typeof settingsJa, "fr">;
