/** Some browsers accept a locale but silently format it in the OS language instead. */
export function needsIntlSupport(locale: string): boolean {
  const language = locale === "pseudo" ? "en" : locale;
  return (
    Intl.DateTimeFormat.supportedLocalesOf(language).length === 0 ||
    Intl.RelativeTimeFormat.supportedLocalesOf(language).length === 0 ||
    Intl.PluralRules.supportedLocalesOf(language).length === 0
  );
}

let loading: Promise<unknown> | undefined;

/** Loaded only for a missing locale. Keep every selectable language usable after the global polyfills load. */
export async function ensureIntlSupport(locale: string): Promise<void> {
  if (!needsIntlSupport(locale)) return;
  loading ??= import("./intl-polyfills");
  try {
    await loading;
  } catch (error) {
    loading = undefined;
    throw error;
  }
}
