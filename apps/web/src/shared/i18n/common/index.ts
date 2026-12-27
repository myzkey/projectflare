import { defineNamespace } from "../define-namespace";
import { useAppTranslation } from "../use-app-translation";
import { commonEn } from "./en";
import { commonJa } from "./ja";

export const commonNs = defineNamespace("common", { ja: commonJa, en: commonEn }, () =>
  import("./other-locales").then((module) => module.commonOtherLocales),
);

/** An error code of the API that has a message of its own in every language. */
export type ApiErrorCode = keyof typeof commonJa.apiErrors;

/** The message key of an API error (or of its code), if the app has one for it. */
export function apiErrorKey(error: unknown): `apiErrors.${ApiErrorCode}` | null {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : error;
  return typeof code === "string" && Object.hasOwn(commonJa.apiErrors, code)
    ? `apiErrors.${code as ApiErrorCode}`
    : null;
}

/** A readable text for a failure: the message of a known API error code, else the error's own message. */
export function useErrorText() {
  const { t } = useAppTranslation(commonNs);
  return (error: unknown) => {
    const key = apiErrorKey(error);
    return key ? t(key) : error instanceof Error ? error.message : String(error);
  };
}
