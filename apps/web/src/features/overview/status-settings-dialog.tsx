import type { Messages, TaskStatusDefinition } from "@projectflare/admin";
import { CheckboxField, Dialog, Divider, Form, IconButton, Inline, Input, Stack } from "@projectflare/ui";
import { Plus } from "lucide-react";
import type { FormEvent } from "react";

export function StatusSettingsDialog(props: {
  open: boolean;
  onClose(): void;
  statuses: TaskStatusDefinition[];
  onCreateStatus(event: FormEvent<HTMLFormElement>): Promise<void>;
  onSaveStatus(status: TaskStatusDefinition, patch: Partial<TaskStatusDefinition>): Promise<void>;
  messages: Messages;
}) {
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title={props.messages.overview.statuses}
      closeLabel={props.messages.dismiss}
    >
      <Stack gap="md">
        <Stack gap="sm">
          {props.statuses.map((status) => (
            <Inline key={status.id} gap="sm">
              <Input
                type="color"
                aria-label={props.messages.overview.statusColor}
                defaultValue={status.color}
                onBlur={(event) => void props.onSaveStatus(status, { color: event.currentTarget.value })}
              />
              <Input
                aria-label={props.messages.overview.statusName}
                defaultValue={status.name}
                onBlur={(event) => void props.onSaveStatus(status, { name: event.currentTarget.value })}
              />
              <Input
                type="number"
                min="1"
                width="short"
                aria-label={props.messages.overview.statusPosition}
                defaultValue={status.position}
                onBlur={(event) => void props.onSaveStatus(status, { position: Number(event.currentTarget.value) })}
              />
              <CheckboxField
                label={props.messages.overview.doneStatus}
                defaultChecked={Boolean(status.is_done)}
                onChange={(event) => void props.onSaveStatus(status, { is_done: event.currentTarget.checked ? 1 : 0 })}
              />
            </Inline>
          ))}
        </Stack>
        <Divider />
        <Form layout="row" onSubmit={(event) => void props.onCreateStatus(event)}>
          <Input name="color" type="color" aria-label={props.messages.overview.statusColor} defaultValue="#64748b" />
          <Input name="name" placeholder={props.messages.overview.newStatus} required />
          <IconButton type="submit" variant="primary" label={props.messages.overview.newStatus} icon={<Plus />} />
        </Form>
      </Stack>
    </Dialog>
  );
}
