import type { Messages } from "@projectflare/admin";
import { Button, Dialog, Form, Input } from "@projectflare/ui";
import { Plus } from "lucide-react";
import type { FormEvent } from "react";

export function CreateProjectDialog(props: {
  open: boolean;
  onClose(): void;
  onCreateProject(event: FormEvent<HTMLFormElement>): Promise<boolean>;
  messages: Messages;
}) {
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title={props.messages.overview.newProject}
      closeLabel={props.messages.dismiss}
    >
      <Form
        onSubmit={async (event) => {
          if (await props.onCreateProject(event)) props.onClose();
        }}
      >
        <Input name="name" placeholder={props.messages.overview.newProjectName} required />
        <Input name="description" placeholder={props.messages.overview.shortDescription} />
        <Button type="submit" icon={<Plus />} fullWidth={true}>
          {props.messages.overview.addProject}
        </Button>
      </Form>
    </Dialog>
  );
}
