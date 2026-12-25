import type { TranslationOf } from "@/shared/i18n";
import type { wikiTemplatesJa } from "./ja";

export const wikiTemplatesEn = {
  label: "Template",
  blank: "Blank",
  minutes: {
    name: "Meeting notes",
    title: "Meeting notes {{date}}",
    body: "## When and who\n\n- Date: {{date}}\n- Attendees:\n\n## Agenda\n\n1. \n\n## Decisions\n\n- \n\n## Action items\n\n- [ ] Owner: Due:\n\n## Notes\n\n",
  },
  adr: {
    name: "ADR (decision record)",
    title: "ADR: ",
    body: "## Status\n\nProposed ({{date}})\n\n## Context\n\nWhat the problem is and why it needs a decision now.\n\n## Decision\n\nWhat we will do.\n\n## Options considered\n\n- Option A:\n- Option B:\n\n## Consequences\n\nWhat gets better, what gets worse, and when to revisit this.\n",
  },
  procedure: {
    name: "Procedure",
    title: "How to: ",
    body: "## Purpose\n\nWhat this procedure gets done.\n\n## Who and what you need\n\n- For:\n- Access and tools:\n\n## Steps\n\n1. \n2. \n3. \n\n## Check\n\nHow to tell it worked.\n\n## If it goes wrong\n\n- \n",
  },
  retrospective: {
    name: "Retrospective",
    title: "Retrospective {{date}}",
    body: "## Period\n\n\n## What went well\n\n- \n\n## What did not\n\n- \n\n## What we will try next\n\n- [ ] \n",
  },
  spec: {
    name: "Specification",
    title: "Spec: ",
    body: "## Summary\n\nWhat we are building, in a sentence.\n\n## Background and goals\n\n\n## Requirements\n\n- \n\n## Out of scope\n\n- \n\n## Screens and API\n\n\n## Acceptance criteria\n\n- [ ] \n\n## Open questions\n\n- \n",
  },
  incident: {
    name: "Incident report",
    title: "Incident {{date}}: ",
    body: "## Summary\n\nWhat happened and who was affected.\n\n## Timeline\n\n- {{date}} hh:mm started\n- hh:mm detected\n- hh:mm resolved\n\n## Cause\n\n\n## Response\n\n\n## Prevention\n\n- [ ] \n",
  },
} as const satisfies TranslationOf<typeof wikiTemplatesJa>;
