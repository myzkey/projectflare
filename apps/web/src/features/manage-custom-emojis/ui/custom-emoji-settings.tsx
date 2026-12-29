import {
  EmojiImage,
  EmptyState,
  Field,
  FileButton,
  IconButton,
  Input,
  ItemList,
  ItemRow,
  Panel,
  Stack,
  Text,
} from "@projectflare/ui";
import { customEmojiLimits } from "@projectflare/core/domain/custom-emoji";
import { ImagePlus, Smile, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  customEmojiLabel,
  customEmojiNameFromFile,
  useCreateCustomEmoji,
  useCustomEmojis,
  useDeleteCustomEmoji,
} from "@/entities/custom-emoji";
import { usePermissions, useSession } from "@/entities/project";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatDate, notify } from "@/shared/lib";
import { customEmojiNs } from "../i18n";

const imageTypes = "image/png,image/gif,image/webp,image/jpeg";

/**
 * The organization's own emoji (stamps): any member adds one by a name and an image; whoever added it, or an admin,
 * deletes it. The server checks the name and the image (docs/architecture.md, "Custom Emoji").
 */
export function CustomEmojiSettings({ workspaceId }: { workspaceId: string | null }) {
  const { t, locale } = useAppTranslation(customEmojiNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { me } = useSession();
  const { isWorkspaceAdmin } = usePermissions();
  const { emojis, isPending } = useCustomEmojis(workspaceId);
  const create = useCreateCustomEmoji(workspaceId);
  const remove = useDeleteCustomEmoji(workspaceId);
  const [name, setName] = useState("");

  const upload = async ([file]: File[]) => {
    if (!file) return;
    const chosen = name.trim() || customEmojiNameFromFile(file.name);
    await create
      .mutateAsync({ name: chosen, file })
      .then((emoji) => {
        setName("");
        notify.success(t("added", { name: customEmojiLabel(emoji.name) }));
      })
      .catch(() => undefined);
  };

  return (
    <Panel icon={<Smile />} title={t("title")} meta={String(emojis.length)}>
      <Stack gap="md">
        <Text size="sm" tone="subtle">
          {t("help")}
        </Text>
        <Stack gap="sm">
          <Field label={t("name")} hint={t("nameHelp")}>
            <Input
              name="name"
              value={name}
              // With the colons it may be typed with.
              maxLength={customEmojiLimits.nameLength + 2}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <div>
            <FileButton
              label={`${t("upload")} (${t("fileHint")})`}
              text={t("upload")}
              icon={<ImagePlus />}
              accept={imageTypes}
              multiple={false}
              variant="primary"
              onFiles={upload}
            />
          </div>
        </Stack>
        {!isPending && !emojis.length ? (
          <EmptyState icon={<Smile />}>{t("empty")}</EmptyState>
        ) : (
          <ItemList label={t("title")}>
            {emojis.map((emoji) => {
              const label = customEmojiLabel(emoji.name);
              const canDelete = isWorkspaceAdmin || (Boolean(me?.id) && emoji.created_by_user_id === me?.id);
              return (
                <ItemRow
                  key={emoji.id}
                  title={label}
                  leading={<EmojiImage src={emoji.image_url} size="lg" />}
                  description={t("addedBy", {
                    name: emoji.created_by_name || commonT("unknown"),
                    date: formatDate(emoji.created_at, locale),
                  })}
                  actions={
                    canDelete && (
                      <IconButton
                        variant="ghost"
                        size="sm"
                        label={`${t("delete")}: ${label}`}
                        icon={<Trash2 />}
                        disabled={remove.isPending}
                        onClick={() => {
                          if (!window.confirm(t("deleteConfirm", { name: label }))) return;
                          remove.mutate(emoji.id, { onSuccess: () => notify.success(t("deleted", { name: label })) });
                        }}
                      />
                    )
                  }
                />
              );
            })}
          </ItemList>
        )}
      </Stack>
    </Panel>
  );
}
