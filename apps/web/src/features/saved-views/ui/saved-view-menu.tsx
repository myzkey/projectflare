import { Button, Dialog, FilterSelect, IconButton, ItemList, ItemRow, Stack, Text } from "@projectflare/ui";
import { ArrowDown, ArrowUp, Bookmark, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { parseAsString, useQueryStates } from "nuqs";
import { useState } from "react";
import { usePermissions } from "@/entities/project";
import type { SavedView, SavedViewLayout, SavedViewState } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { savedViewsNs } from "../i18n";
import { useSavedViewMutations, useSavedViews } from "../model/saved-view-queries";
import { canOpenView, sameViewState, viewParams, viewRoute, viewSearch, viewStateOf } from "../model/view-state";
import { SavedViewDialog, viewErrorMessage } from "./saved-view-dialog";

const queryParsers = Object.fromEntries(viewParams.map((name) => [name, parseAsString])) as Record<
  (typeof viewParams)[number],
  typeof parseAsString
>;
const saveChoice = "__save";
const manageChoice = "__manage";

/**
 * The project's saved views as a menu on the task list, board and Gantt chart: choosing one opens its page with its
 * filters, sort and grouping. The view the current query matches shows as chosen. The menu also saves the current
 * query as a view, and opens the list of views to rename, overwrite, order and delete them.
 */
export function SavedViewMenu({ projectId, layout }: { projectId: string | null; layout: SavedViewLayout }) {
  const { t } = useAppTranslation(savedViewsNs);
  const [query] = useQueryStates(queryParsers);
  const current = viewStateOf(query);
  const { views } = useSavedViews(projectId);
  const [dialog, setDialog] = useState<"save" | "manage" | null>(null);
  if (!projectId) return null;
  const active = views.find(
    (view) => view.layout === layout && canOpenView(view) && sameViewState(view.state, current),
  );
  const mine = views.filter((view) => view.owner_user_id !== null);
  const shared = views.filter((view) => view.owner_user_id === null);
  const option = (view: SavedView) => (
    <option key={view.id} value={view.id} disabled={!canOpenView(view)}>
      {canOpenView(view)
        ? view.layout === layout
          ? view.name
          : `${view.name} · ${t(`layouts.${view.layout}`)}`
        : t("cannotOpen", { name: view.name })}
    </option>
  );

  return (
    <>
      <FilterSelect
        label={t("label")}
        icon={<Bookmark aria-hidden />}
        value={active?.id ?? ""}
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (value === saveChoice || value === manageChoice) {
            return setDialog(value === saveChoice ? "save" : "manage");
          }
          const view = views.find((item) => item.id === value);
          if (view) navigate(viewRoute(view.layout, projectId), { search: viewSearch(view.state) });
        }}
      >
        <option value="">{t("none")}</option>
        {mine.length > 0 && <optgroup label={t("mine")}>{mine.map(option)}</optgroup>}
        {shared.length > 0 && <optgroup label={t("shared")}>{shared.map(option)}</optgroup>}
        <option value={saveChoice}>{t("save")}</option>
        {views.length > 0 && <option value={manageChoice}>{t("manage")}</option>}
      </FilterSelect>
      {dialog === "save" && (
        <SavedViewDialog projectId={projectId} layout={layout} state={current} onClose={() => setDialog(null)} />
      )}
      {dialog === "manage" && (
        <ManageViewsDialog
          projectId={projectId}
          views={views}
          layout={layout}
          state={current}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}

/**
 * Every view the user may see, theirs first: each they may change can be overwritten with the current query,
 * renamed or shared, moved within its group, or deleted with a second press.
 */
function ManageViewsDialog(props: {
  projectId: string;
  views: SavedView[];
  layout: SavedViewLayout;
  state: SavedViewState;
  onClose(): void;
}) {
  const { t } = useAppTranslation(savedViewsNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { canEdit } = usePermissions(props.projectId);
  const { update, reorder, remove } = useSavedViewMutations(props.projectId);
  const [editing, setEditing] = useState<SavedView | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const fail = (failure: unknown) => notify.error(t(viewErrorMessage(failure)));
  const groups = [
    props.views.filter((view) => view.owner_user_id !== null),
    props.views.filter((view) => view.owner_user_id === null),
  ];
  const move = (group: SavedView[], index: number, step: number) => {
    const ids = group.map((view) => view.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + step, 0, id as string);
    reorder.mutate({ shared: group[0]?.owner_user_id === null, ids }, { onError: fail });
  };

  return (
    <Dialog open={true} onClose={props.onClose} title={t("manageTitle")} closeLabel={commonT("dismiss")} size="lg">
      <Stack gap="md">
        {props.views.length === 0 ? (
          <Text tone="muted">{t("empty")}</Text>
        ) : (
          <Text size="sm" tone="muted">
            {t("manageHint")}
          </Text>
        )}
        {groups.map(
          (group, groupIndex) =>
            group.length > 0 && (
              <Stack key={groupIndex === 0 ? "mine" : "shared"} gap="xs">
                <Text size="sm" weight="medium" tone="muted">
                  {groupIndex === 0 ? t("mine") : t("shared")}
                </Text>
                <ItemList label={groupIndex === 0 ? t("mine") : t("shared")}>
                  {group.map((view, index) => {
                    const changeable = view.owner_user_id !== null || canEdit;
                    return (
                      <ItemRow
                        key={view.id}
                        title={view.name}
                        description={t("layoutOf", { layout: t(`layouts.${view.layout}`) })}
                        actions={
                          changeable && (
                            <>
                              <IconButton
                                size="sm"
                                variant="ghost"
                                label={t("moveUp", { name: view.name })}
                                icon={<ArrowUp />}
                                disabled={index === 0}
                                onClick={() => move(group, index, -1)}
                              />
                              <IconButton
                                size="sm"
                                variant="ghost"
                                label={t("moveDown", { name: view.name })}
                                icon={<ArrowDown />}
                                disabled={index === group.length - 1}
                                onClick={() => move(group, index, 1)}
                              />
                              <Button
                                size="sm"
                                variant="secondary"
                                icon={<RefreshCw />}
                                aria-label={t("updateToCurrent", { name: view.name })}
                                onClick={() =>
                                  update.mutate(
                                    { viewId: view.id, layout: props.layout, state: props.state },
                                    {
                                      onSuccess: () => notify.success(t("updated", { name: view.name })),
                                      onError: fail,
                                    },
                                  )
                                }
                              >
                                {t("overwriteButton")}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                icon={<Pencil />}
                                aria-label={t("edit", { name: view.name })}
                                onClick={() => setEditing(view)}
                              >
                                {t("editButton")}
                              </Button>
                              <Button
                                size="sm"
                                variant={confirming === view.id ? "danger" : "ghost"}
                                icon={<Trash2 />}
                                aria-label={
                                  confirming === view.id ? t("removeConfirm") : t("remove", { name: view.name })
                                }
                                onBlur={() => setConfirming((value) => (value === view.id ? null : value))}
                                onClick={() => {
                                  if (confirming !== view.id) return setConfirming(view.id);
                                  setConfirming(null);
                                  remove.mutate(view.id, {
                                    onSuccess: () => notify.success(t("removed", { name: view.name })),
                                    onError: fail,
                                  });
                                }}
                              >
                                {confirming === view.id ? t("removeConfirmButton") : t("removeButton")}
                              </Button>
                            </>
                          )
                        }
                      />
                    );
                  })}
                </ItemList>
              </Stack>
            ),
        )}
      </Stack>
      {editing && (
        <SavedViewDialog
          projectId={props.projectId}
          view={editing}
          layout={editing.layout}
          state={editing.state}
          onClose={() => setEditing(null)}
        />
      )}
    </Dialog>
  );
}
