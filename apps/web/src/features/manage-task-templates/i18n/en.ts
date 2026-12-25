import type { TranslationOf } from "@/shared/i18n";
import type { manageTaskTemplatesJa } from "./ja";

export const manageTaskTemplatesEn = {
  title: "Templates",
  description:
    "Starting values for tasks you make often. Chosen at the top of the new task form, they fill in the title, description, priority, category and tags.",
  empty: "No templates yet.",
  add: "Add template",
  edit: "Edit {{name}}",
  editTitle: "Edit template",
  newTitle: "New template",
  fromTaskTitle: "Save as template",
  name: "Template name",
  namePlaceholder: "e.g. Bug report",
  taskTitle: "Task title to start with",
  descriptionField: "Description",
  priority: "Priority",
  noPriority: "Not set",
  category: "Category",
  noCategory: "Not set",
  tags: "Tags",
  save: "Save",
  saved: "Saved the template “{{name}}”",
  moveUp: "Move {{name}} up",
  moveDown: "Move {{name}} down",
  drag: "Drag {{name}} to reorder",
  remove: "Delete {{name}}",
  removeConfirm: "Press again to delete. Tasks made from it stay as they are.",
  readOnly: "Only editors and above can change templates.",
  summary: {
    priority: "Priority: {{value}}",
    category: "Category: {{value}}",
    tags: "Tags: {{value}}",
  },
  errors: {
    template_name_required: "Enter a template name.",
    template_name_too_long: "Keep the template name to 60 characters.",
    template_title_too_long: "Keep the task title to 200 characters.",
    template_too_many_tags: "Up to 20 tags.",
    category_not_found: "That category no longer exists.",
    failed: "Could not save.",
  },
} as const satisfies TranslationOf<typeof manageTaskTemplatesJa>;
