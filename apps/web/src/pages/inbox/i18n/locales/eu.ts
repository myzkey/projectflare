import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: {
    notifications: "Jakinarazpenak",
    announcements: "Oharrak",
  },
  list: "Jakinarazpenak",
  show: "Erakutsi",
  all: "Denak",
  unread: "Irakurri gabeak",
  unreadCount: "{{count}} irakurri gabe",
  help: "Zuri esleitutako zereginak, zure zereginetako iruzkinak eta @aipamenak hona iristen dira. Iruzkin batean norbait aipatzeko, idatzi “@” eta haren izena (edo helbide elektronikoaren @ aurreko zatia).",
  empty:
    "Ez dago jakinarazpenik oraindik. Norbaitek zeregin bat esleitzen dizunean edo aipatzen zaituenean agertzen dira hemen.",
  emptyUnread: "Ez dago irakurri gabeko jakinarazpenik.",
  showMore: "Erakutsi gehiago",
} satisfies LocaleTranslation<typeof inboxPageJa, "eu">;
