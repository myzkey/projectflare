import type { LocaleTranslation } from "@/shared/i18n";
import type { joinJa } from "../ja";

export default {
  inviteTitle: "Batu {{workspace}} erakundera",
  invitedBy: "{{name}}(e)k gonbidatu zaitu.",
  details: "{{email}} gisa sartuko zara, rol honekin: {{role}}.",
  project: "“{{name}}” proiektuan sartuko zara, rol honekin: {{role}}.",
  accept: "Onartu gonbidapena",
  joined: "Sartu zara.",
  open: "Ireki",
  accepting: "Sartzen…",
  invalid: "Gonbidapen hau ezin da erabili",
  invalidHelp:
    "Iraungita dago, baliogabetu egin da edo erabili da jada. Eskatu gonbidatu zaituenari berriro bidaltzeko.",
  mismatch: "Gonbidapen hau {{email}} helbidearentzat da. Hasi saioa helbide elektroniko horrekin.",
  signedInAs: "Saioa hasita: {{email}}",
  noAccessTitle: "Oraindik ez zaude erakunde batean",
  noAccessHelp:
    "ProjectFlare gonbidapen bidez bakarrik erabil daiteke. Eskatu erakundeko administratzaile bati helbide elektroniko hau gonbidatzeko, eta ireki orria berriro sartzeko.",
  reload: "Kargatu berriro",
  setupTitle: "Konfiguratu Cloudflare Access",
  setupHelp:
    "Hedapena eginda dago. ProjectFlare Cloudflare Accessen atzean exekutatzen da, eta horrek esaten dio nork hasten duen saioa. Konfiguratu arte, inork ezin du saioa hasi.",
  setupAccessApp:
    "Cloudflareren panelean, ireki Zero Trust → Access → Applications, gehitu self-hosted aplikazio bat {{host}} helbiderako, eta eman zure taldea baimentzen duen gidalerro bat (adibidez, zure posta-domeinua).",
  setupVariables:
    "Workers & Pages → Worker hau → Settings → Variables and Secrets atalean, gehitu ACCESS_TEAM_DOMAIN (adib. acme.cloudflareaccess.com) eta ACCESS_AUD (aplikazioaren Application Audience (AUD) Tag-a).",
  setupSignIn:
    "Kargatu berriro orri hau eta hasi saioa. Saioa hasten duen lehen pertsona erakundearen jabe bihurtzen da.",
  setupGuide: "Ireki konfigurazio-gida",
} satisfies LocaleTranslation<typeof joinJa, "eu">;
