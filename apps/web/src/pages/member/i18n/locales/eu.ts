import type { LocaleTranslation } from "@/shared/i18n";
import type { memberPageJa } from "../ja";

export default {
  back: "Itzuli erakundeko kideetara",
  profile: "Profila",
  joined: "Sartze-data: {{date}}",
  openAccount: "Ireki ezarpen pertsonalak",
  projects: "Proiektuak",
  projectsHelp: "Kide hau dagoen proiektuak, zuk ikus ditzakezunen artean.",
  viaWorkspace: "Erakundeko rola {{role}} denez, proiektu guztien administratzailea da.",
  noProjects: "Ez dago inongo proiektutan.",
  openTasks: "{{count}} zeregin ireki esleituta",
  openTasks_one: "Zeregin ireki bat esleituta",
  showTasks: "Erakutsi bere zereginak",
  open: "Ireki",
  notFound: "Pertsona hau ez da erakundeko kidea.",
} satisfies LocaleTranslation<typeof memberPageJa, "eu">;
