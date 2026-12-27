import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "Inviter un membre",
  title: "Inviter dans l’organisation",
  project: "Projet à rejoindre (facultatif)",
  noProject: "Aucun (organisation uniquement)",
  email: "Adresse e-mail à inviter",
  send: "Envoyer l’invitation",
  sent: "Invitation envoyée à {{email}}.",
  added: "{{email}} a été ajouté au projet.",
  notSent: "Aucun e-mail n’a été envoyé. Envoyez ce lien à {{email}} (valable jusqu’au {{date}}).",
  link: "Lien d’invitation",
  copy: "Copier",
  copied: "Lien d’invitation copié.",
  hint: "Les personnes invitées rejoignent l’organisation en se connectant avec cette adresse e-mail. Votre politique Cloudflare Access doit d’abord autoriser cette adresse (ou son domaine) à se connecter.",
  accessGuide: "Comment les autoriser dans Access",
} satisfies LocaleTranslation<typeof inviteMemberJa, "fr">;
