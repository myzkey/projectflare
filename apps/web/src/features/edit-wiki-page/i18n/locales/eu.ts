import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiTemplatesJa } from "../ja";

export default {
  label: "Txantiloia",
  blank: "Hutsa",
  minutes: {
    name: "Bileraren akta",
    title: "Bileraren akta {{date}}",
    body: "## Noiz eta nor\n\n- Data: {{date}}\n- Bertaratuak:\n\n## Gai-zerrenda\n\n1. \n\n## Erabakiak\n\n- \n\n## Ekintzak\n\n- [ ] Arduraduna: Epemuga:\n\n## Oharrak\n\n",
  },
  adr: {
    name: "ADR (erabakien erregistroa)",
    title: "Erabakia (ADR): ",
    body: "## Egoera\n\nProposatua ({{date}})\n\n## Testuingurua\n\nZein den arazoa eta zergatik behar duen orain erabaki bat.\n\n## Erabakia\n\nZer egingo dugun.\n\n## Aztertutako aukerak\n\n- A aukera:\n- B aukera:\n\n## Ondorioak\n\nZer hobetzen den, zer okertzen den eta noiz berrikusi.\n",
  },
  procedure: {
    name: "Prozedura",
    title: "Nola: ",
    body: "## Helburua\n\nProzedura honek zer lortzen duen.\n\n## Norentzat eta zer behar den\n\n- Norentzat:\n- Sarbidea eta tresnak:\n\n## Urratsak\n\n1. \n2. \n3. \n\n## Egiaztapena\n\nNola jakin ondo atera den.\n\n## Gaizki ateratzen bada\n\n- \n",
  },
  retrospective: {
    name: "Atzera begirakoa",
    title: "Atzera begirakoa {{date}}",
    body: "## Epea\n\n\n## Ondo joan dena\n\n- \n\n## Ondo joan ez dena\n\n- \n\n## Hurrengoan probatuko duguna\n\n- [ ] \n",
  },
  spec: {
    name: "Zehaztapena",
    title: "Zehaztapena: ",
    body: "## Laburpena\n\nZer eraikitzen ari garen, esaldi batean.\n\n## Testuingurua eta helburuak\n\n\n## Eskakizunak\n\n- \n\n## Esparrutik kanpo\n\n- \n\n## Pantailak eta APIa\n\n\n## Onarpen-irizpideak\n\n- [ ] \n\n## Galdera irekiak\n\n- \n",
  },
  incident: {
    name: "Gorabehera-txostena",
    title: "Gorabehera {{date}}: ",
    body: "## Laburpena\n\nZer gertatu den eta nori eragin dion.\n\n## Kronologia\n\n- {{date}} hh:mm hasiera\n- hh:mm detekzioa\n- hh:mm konponketa\n\n## Kausa\n\n\n## Erantzuna\n\n\n## Prebentzioa\n\n- [ ] \n",
  },
} satisfies LocaleTranslation<typeof wikiTemplatesJa, "eu">;
