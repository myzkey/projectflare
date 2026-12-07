import { Button, Dialog, Form, Input } from "@projectflare/ui";
import { Plus } from "lucide-react";
import { projectNs, useCreateProject } from "@/entities/project";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";

/** Creates a project and opens its overview. */
export function CreateProjectDialog(props: { open: boolean; onClose(): void }) {
  const { t } = useAppTranslation(projectNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const createProject = useCreateProject();

  return (
    <Dialog open={props.open} onClose={props.onClose} title={t("new")} closeLabel={commonT("dismiss")}>
      <Form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          createProject.mutate(Object.fromEntries(new FormData(form).entries()), {
            onSuccess: (project) => {
              form.reset();
              props.onClose();
              navigate({ view: "overview", projectId: project.id, taskId: null });
            },
          });
        }}
      >
        <Input name="name" placeholder={t("name")} required />
        <Input name="description" placeholder={t("description")} />
        <Button type="submit" icon={<Plus />} fullWidth={true}>
          {t("create")}
        </Button>
      </Form>
    </Dialog>
  );
}
