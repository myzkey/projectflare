import type { TranslationOf } from "@/shared/i18n";
import type { manageVersionReportJa } from "./ja";

export const manageVersionReportEn = {
  title: "Version report",
  help: "Optional. Tells the maintainer of ProjectFlare which version this installation runs, to plan support and security fixes. Nothing is sent until an admin turns it on. It is separate from the update check.",
  notAvailable: "Only owners and admins of the organization set up first can see this setting.",
  managed: "Your provider runs this installation and already knows its version. No version report is sent from here.",
  loadFailed: "Could not load the version report settings. Reload the page to try again.",
  switchLabel: "Send the version report",
  stateOn: "On. A report is sent about once a day.",
  stateBlocked: "On, but nothing is sent at the moment.",
  stateOff: "Off. Nothing is sent.",
  stateUnchosen: "Nobody has chosen yet, so it is off. Nothing is sent.",
  blocked: {
    forcedOff:
      "This installation forces the report off with the VERSION_REPORT variable. Nothing is sent, and it cannot be turned on here.",
    noDestination:
      "No destination is configured (the VERSION_REPORT_URL variable), so nothing can be sent. The report cannot be turned on until one is.",
    invalidDestination:
      "The destination in VERSION_REPORT_URL is not a plain https address, so nothing is sent and the report cannot be turned on.",
    build:
      "This deployment has no official build id (12 hexadecimal characters), so nothing is sent and the report cannot be turned on. Deploy with the official deploy script.",
    unreportable:
      "The {{field}} of this deployment is not in a form the report can carry, so nothing is sent and the report cannot be turned on.",
  },
  whatLabel: "What is sent",
  whatValue: "Only the six fields shown below. No names, email addresses, URLs, counts, or task and wiki content.",
  destinationLabel: "Destination",
  destinationNone: "Not configured",
  frequencyLabel: "How often",
  frequencyValue: "About once every 24 hours",
  retentionLabel: "How long it is kept",
  retentionValue:
    "Deleted 60 days after the last report. The receiver's database can still restore a deleted record for up to 30 more days.",
  stopLabel: "How to stop",
  stopValue:
    "Turn it off here at any time: nothing is sent from that moment. Setting the VERSION_REPORT variable to off stops it too.",
  payloadLabel: "What this installation sends",
  idPlaceholder: "a random id, made when you turn this on",
  idLabel: "Instance id",
  idHelp:
    "A random id, not made from anything about you, your organization or your server. It stays the same when you turn the report off and on again.",
  newId: "Make a new id",
  newIdDone: "A new id was made.",
  lastLabel: "Last attempt",
  nextLabel: "Next report",
  result: {
    sent: "Received",
    rejected: "Refused by the receiver",
    redirected: "Not sent: the destination answered with a redirect",
    rateLimited: "The receiver asked to wait",
    unavailable: "The receiver was not available",
    unreachable: "The receiver could not be reached",
  },
  turnedOn: "The version report is on.",
  turnedOff: "The version report is off. Nothing more is sent.",
  saveFailed: "Could not save. Try again.",
  details: "Details in the documentation",
  onboardingTitle: "Share the running version?",
  onboardingHelp:
    "ProjectFlare can tell its maintainer which version this installation runs. It is optional and stays off unless you choose to send it. You can change it at any time in Settings → System.",
  choiceLabel: "Version report",
  choiceSend: "Send the version report",
  choiceKeepOff: "Do not send",
} as const satisfies TranslationOf<typeof manageVersionReportJa>;
