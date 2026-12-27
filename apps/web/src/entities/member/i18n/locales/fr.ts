import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "Non assignée",
  workspaceRole: {
    owner: "Propriétaire",
    admin: "Administrateur",
    member: "Membre",
  },
  workspaceRoleHelp: {
    owner: "Gère tout dans l’organisation, y compris ses propriétaires.",
    admin: "Gère les paramètres de l’organisation, les invitations et tous les projets.",
    member: "Ne voit que les projets dont il fait partie.",
  },
  projectRole: {
    admin: "Administrateur",
    editor: "Éditeur",
    viewer: "Lecteur",
  },
  projectRoleHelp: {
    admin: "Gère les paramètres, les membres, les statuts et les intégrations du projet, et peut l’exporter.",
    editor: "Crée et modifie les tâches, les commentaires et les pages du wiki.",
    viewer: "Peut seulement consulter.",
  },
  you: "Vous",
  role: "Rôle",
  projectRoleLabel: "Rôle dans le projet",
  remove: "Retirer",
  email: "E-mail",
  noName: "Sans nom",
  error: {
    forbidden: "Vous n’avez pas l’autorisation d’effectuer cette action.",
    owner_required: "Seuls les propriétaires peuvent ajouter ou modifier des propriétaires.",
    last_owner: "L’organisation doit avoir au moins un propriétaire.",
    already_member: "Cette personne fait déjà partie de l’organisation.",
    invalid_email: "Saisissez une adresse e-mail valide.",
    invitation_email_mismatch: "Connectez-vous avec l’adresse e-mail qui a été invitée.",
    invitation_not_found: "L’invitation est introuvable ou a expiré.",
  },
} satisfies LocaleTranslation<typeof memberJa, "fr">;
