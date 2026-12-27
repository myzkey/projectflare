import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "Únete a {{workspace}}",
  invitedBy: "{{name}} te invitó.",
  details: "Te unes como {{email}} con el rol {{role}}.",
  project: "Te unes al proyecto “{{name}}” como {{role}}.",
  accept: "Aceptar invitación",
  joined: "Te uniste.",
  open: "Abrir",
  accepting: "Uniéndote…",
  invalid: "No se puede usar esta invitación",
  invalidHelp: "Venció, se revocó o ya se usó. Pide a la persona que te invitó que la vuelva a enviar.",
  mismatch: "Esta invitación es para {{email}}. Inicia sesión con ese correo.",
  signedInAs: "Sesión iniciada como {{email}}",
  noAccessTitle: "Aún no estás en ninguna organización",
  noAccessHelp:
    "ProjectFlare funciona solo por invitación. Pide a un administrador de la organización que invite a este correo y luego vuelve a abrir la página para unirte.",
  reload: "Recargar",
  setupTitle: "Configura Cloudflare Access",
  setupHelp:
    "La implementación terminó. ProjectFlare funciona detrás de Cloudflare Access, que le indica quién inicia sesión. Hasta que lo configures, nadie puede iniciar sesión.",
  setupAccessApp:
    "En el panel de Cloudflare, abre Zero Trust → Access → Applications, agrega una aplicación self-hosted para {{host}} y asígnale una política que permita a tu equipo (por ejemplo, el dominio de tu correo).",
  setupVariables:
    "En Workers & Pages → este Worker → Settings → Variables and Secrets, agrega ACCESS_TEAM_DOMAIN (p. ej., acme.cloudflareaccess.com) y ACCESS_AUD (el Application Audience (AUD) Tag de la aplicación).",
  setupSignIn:
    "Recarga esta página e inicia sesión. La primera persona que inicie sesión será la propietaria de la organización.",
  setupGuide: "Abrir la guía de configuración",
} satisfies LocaleTranslation<typeof joinJa, "es-419">;
