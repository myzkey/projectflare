import type { InstalledPlugin, Locale, Messages, PluginDescriptor } from "@projectflare/admin";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ChipList,
  CodeBlock,
  Inline,
  ListItem,
  MetaItem,
  Panel,
  SplitLayout,
  Stack,
  Text,
} from "@projectflare/ui";
import { PlugZap, Plus, Power, RadioTower, Save, ShieldCheck } from "lucide-react";
import { formatDate } from "@/shared/format-date";

export function Plugins(props: {
  catalog: PluginDescriptor[];
  installed: InstalledPlugin[];
  routeResult: string | null;
  onInstall(plugin: PluginDescriptor): Promise<void>;
  onSetEnabled(plugin: InstalledPlugin, enabled: boolean): Promise<void>;
  onInvokeStatus(plugin: InstalledPlugin): Promise<void>;
  messages: Messages;
  locale: Locale;
}) {
  const installedById = new Map(props.installed.map((plugin) => [plugin.plugin_id, plugin]));
  const enabledCount = props.installed.filter((plugin) => plugin.enabled).length;

  return (
    <SplitLayout
      aside={
        <Panel
          icon={<ShieldCheck />}
          title={props.messages.plugins.installedPlugins}
          meta={props.messages.plugins.enabledCount(enabledCount)}
        >
          <Stack gap="sm">
            {props.installed.map((plugin) => (
              <ListItem
                key={plugin.plugin_id}
                title={plugin.descriptor?.name ?? plugin.plugin_id}
                meta={`${plugin.enabled ? props.messages.plugins.enabled : props.messages.plugins.disabled} / ${formatDate(plugin.updated_at, props.locale)}`}
              />
            ))}
          </Stack>
          <CodeBlock label={props.messages.plugins.routeResult}>
            {props.routeResult ?? props.messages.plugins.noRouteResult}
          </CodeBlock>
        </Panel>
      }
    >
      <Panel
        icon={<PlugZap />}
        title={props.messages.plugins.catalog}
        meta={props.messages.plugins.availableCount(props.catalog.length)}
      >
        {props.catalog.map((plugin) => {
          const installed = installedById.get(plugin.id);
          return (
            <Card key={plugin.id} tone={installed?.enabled ? "success" : "default"}>
              <CardHeader
                title={plugin.name}
                subtitle={`${plugin.id} / v${plugin.version}`}
                trailing={
                  <Badge tone={installed ? "success" : "neutral"}>
                    {installed ? props.messages.plugins.installed : props.messages.plugins.notInstalled}
                  </Badge>
                }
              />
              <Text as="p" tone="muted">
                {plugin.description}
              </Text>
              <ChipList items={plugin.capabilities} mono={true} label={props.messages.plugins.capabilities} />
              <Inline justify="between" wrap={true} gap="md">
                <Inline gap="md" wrap={true}>
                  <MetaItem icon={<ShieldCheck />}>
                    {props.messages.plugins.hookCount(plugin.hooks?.length ?? 0)}
                  </MetaItem>
                  <MetaItem icon={<RadioTower />}>
                    {props.messages.plugins.routeCount(plugin.routes?.length ?? 0)}
                  </MetaItem>
                  <MetaItem icon={<Save />}>
                    {props.messages.plugins.storageCount(plugin.storage?.length ?? 0)}
                  </MetaItem>
                </Inline>
                <Inline gap="sm" wrap={true}>
                  {installed ? (
                    <>
                      <Button
                        size="sm"
                        variant={installed.enabled ? "danger" : "secondary"}
                        icon={<Power />}
                        onClick={() => void props.onSetEnabled(installed, !installed.enabled)}
                      >
                        {installed.enabled ? props.messages.plugins.disable : props.messages.plugins.enable}
                      </Button>
                      {plugin.routes?.some((route) => route.name === "status" && route.method === "POST") && (
                        <Button size="sm" icon={<RadioTower />} onClick={() => void props.onInvokeStatus(installed)}>
                          {props.messages.plugins.runStatus}
                        </Button>
                      )}
                    </>
                  ) : (
                    <Button size="sm" icon={<Plus />} onClick={() => void props.onInstall(plugin)}>
                      {props.messages.plugins.install}
                    </Button>
                  )}
                </Inline>
              </Inline>
            </Card>
          );
        })}
      </Panel>
    </SplitLayout>
  );
}
