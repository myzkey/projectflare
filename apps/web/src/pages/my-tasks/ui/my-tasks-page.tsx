import {
  Badge,
  EmptyState,
  FieldRow,
  Panel,
  RowTitle,
  SegmentedControl,
  SegmentedItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TablePlaceholder,
  TableRow,
  Text,
  Toast,
} from "@projectflare/ui";
import { ListTodo } from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { useMemo } from "react";
import { useWorkspaceMembers } from "@/entities/member";
import { useProjects, useSession } from "@/entities/project";
import { type DueGroup, DueDate, groupTasksByDue, TaskChips, taskNs, useWorkspaceTasks } from "@/entities/task";
import { PrioritySelect } from "@/features/change-task-priority";
import { StatusSelect } from "@/features/change-task-status";
import { useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { myTasksNs } from "../i18n";

const statuses = ["open", "all"] as const;
const dueStates: Record<DueGroup, "overdue" | "soon" | "normal"> = {
  overdue: "overdue",
  today: "soon",
  week: "normal",
  later: "normal",
  noDate: "normal",
  done: "normal",
};

/**
 * Tasks across every project the person can see, grouped by when they are due: theirs by default, or anyone's
 * or one person's (?assignee=), open or all (?status=), in one project or all (?project=).
 */
export function MyTasksPage() {
  const { t } = useAppTranslation(myTasksNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { workspace } = useSession();
  const workspaceId = workspace?.id ?? null;
  const { projects } = useProjects();
  const { members } = useWorkspaceMembers(workspaceId);
  const [assignee, setAssignee] = useQueryState("assignee", parseAsString.withDefault("me"));
  const [status, setStatus] = useQueryState("status", parseAsStringLiteral(statuses).withDefault("open"));
  const [projectId, setProjectId] = useQueryState("project", parseAsString.withDefault(""));
  const { tasks, truncated, isPending } = useWorkspaceTasks(workspaceId, { assignee, status });
  const shown = useMemo(
    () => (projectId ? tasks.filter((task) => task.project_id === projectId) : tasks),
    [tasks, projectId],
  );
  const groups = useMemo(() => groupTasksByDue(shown), [shown]);
  const projectName = (id: string) => projects.find((project) => project.id === id)?.name ?? id;
  const mine = assignee === "me";

  return (
    <Stack gap="md">
      <Panel
        icon={<ListTodo />}
        title={t("filters")}
        meta={t("count", { count: shown.length })}
        actions={
          <SegmentedControl label={t("status")}>
            {statuses.map((value) => (
              <SegmentedItem key={value} active={status === value} onClick={() => void setStatus(value)}>
                {t(value)}
              </SegmentedItem>
            ))}
          </SegmentedControl>
        }
      >
        <Text size="sm" tone="subtle">
          {t("help")}
        </Text>
        <FieldRow>
          <Select
            aria-label={t("assignee")}
            value={assignee}
            onChange={(event) => void setAssignee(event.currentTarget.value)}
          >
            <option value="me">{t("me")}</option>
            <option value="any">{t("anyone")}</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {member.name || member.email}
              </option>
            ))}
          </Select>
          <Select
            aria-label={t("project")}
            value={projectId}
            onChange={(event) => void setProjectId(event.currentTarget.value || null)}
          >
            <option value="">{t("allProjects")}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
        </FieldRow>
        {truncated && (
          <Toast tone="warning" live={true}>
            {t("truncated")}
          </Toast>
        )}
        {!groups.length && !isPending && (
          <EmptyState>{mine && status === "open" ? t("emptyMine") : t("empty")}</EmptyState>
        )}
      </Panel>

      {groups.map(({ group, tasks: grouped }) => (
        <Panel key={group} title={t(`group.${group}`)} meta={String(grouped.length)}>
          <Table label={t(`group.${group}`)}>
            <TableHead>
              <TableHeaderCell primary={true}>{taskT("field.title")}</TableHeaderCell>
              <TableHeaderCell width="md" hideWhenNarrow="sm">
                {t("project")}
              </TableHeaderCell>
              <TableHeaderCell width="sm">{taskT("field.status")}</TableHeaderCell>
              <TableHeaderCell width="xs" hideWhenNarrow="sm">
                {taskT("field.priority")}
              </TableHeaderCell>
              {!mine && (
                <TableHeaderCell width="md" hideWhenNarrow="md">
                  {taskT("field.assignee")}
                </TableHeaderCell>
              )}
              <TableHeaderCell width="xs">{taskT("field.due")}</TableHeaderCell>
            </TableHead>
            <TableBody>
              {grouped.map((task) => (
                <TableRow key={task.id} accentColor={task.status_color ?? undefined}>
                  <TableCell primary={true}>
                    <RowTitle
                      title={task.title}
                      onClick={() => navigate({ view: "task", projectId: task.project_id, taskId: task.id })}
                    >
                      <TaskChips task={task} hideAssignee={true} />
                    </RowTitle>
                  </TableCell>
                  <TableCell hideWhenNarrow="sm" title={projectName(task.project_id)}>
                    <Badge>{projectName(task.project_id)}</Badge>
                  </TableCell>
                  <TableCell>
                    <StatusSelect task={task} />
                  </TableCell>
                  <TableCell tight={true} hideWhenNarrow="sm">
                    <PrioritySelect task={task} />
                  </TableCell>
                  {!mine && (
                    <TableCell hideWhenNarrow="md" title={task.assignee_name || undefined}>
                      {task.assignee_name ? (
                        <Text size="sm" tone="muted" truncate={true}>
                          {task.assignee_name}
                        </Text>
                      ) : (
                        <TablePlaceholder />
                      )}
                    </TableCell>
                  )}
                  <TableCell>
                    <DueDate value={task.due_on} state={dueStates[group]} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      ))}
    </Stack>
  );
}
