import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify } from "./notify";

/**
 * Copies text to the clipboard and says so with `done`. A copy the browser refuses (no permission, no clipboard on
 * this page) is said too, with `failed` or the app's own words for it: nobody pastes what was not copied.
 */
export function useCopyText() {
  const { t } = useAppTranslation(commonNs);
  return (text: string, done: string, failed: string = t("copyFailed")) =>
    void Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(
        () => notify.success(done),
        () => notify.error(failed),
      );
}
