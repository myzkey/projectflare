import { SegmentedControl, SegmentedItem } from "@projectflare/ui";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { AutomationsPanel } from "@/features/manage-automations";
import { useAppTranslation } from "@/shared/i18n";
import { integrationsNs } from "../i18n";
import { GitHubSection } from "./github-section";
import { NotificationsSection } from "./notifications-section";
import { WebhooksSection } from "./webhooks-section";

const sections = ["github", "webhooks", "notifications", "automations"] as const;

/**
 * GitHub repositories, generic webhooks, notification channels and automation rules of a project,
 * as tabs (?section=). Each tab reads only what it shows.
 */
export function IntegrationsPage({ projectId }: { projectId: string }) {
  const { t } = useAppTranslation(integrationsNs);
  const [section, setSection] = useQueryState("section", parseAsStringLiteral(sections).withDefault("github"));
  const labels = {
    github: "GitHub",
    webhooks: t("webhooks"),
    notifications: t("notifications"),
    automations: t("automations"),
  };

  return (
    <>
      <SegmentedControl label={t("sections")}>
        {sections.map((value) => (
          <SegmentedItem key={value} active={section === value} onClick={() => setSection(value)}>
            {labels[value]}
          </SegmentedItem>
        ))}
      </SegmentedControl>
      {section === "github" && <GitHubSection projectId={projectId} />}
      {section === "webhooks" && <WebhooksSection projectId={projectId} />}
      {section === "notifications" && <NotificationsSection projectId={projectId} />}
      {section === "automations" && <AutomationsPanel projectId={projectId} />}
    </>
  );
}
