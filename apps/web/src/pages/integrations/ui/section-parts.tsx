import { ListSkeleton } from "@projectflare/ui";
import type { FormEvent } from "react";
import { commonNs, useAppTranslation } from "@/shared/i18n";

/** Submits a form's fields; the form is cleared once saved. */
export function submit(mutate: (body: Record<string, unknown>, options: { onSuccess(): void }) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    mutate(Object.fromEntries(new FormData(form).entries()), { onSuccess: () => form.reset() });
  };
}

/** What is still on its way: rows in the shape of the list, never "none yet" before it has come. */
export function LoadingRows() {
  const { t: commonT } = useAppTranslation(commonNs);
  return <ListSkeleton label={commonT("loadingContent")} rows={2} rowHeight="lg" framed={false} />;
}
