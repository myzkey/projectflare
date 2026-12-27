import { QueryClientProvider } from "@tanstack/react-query";
import type { i18n } from "i18next";
import { NuqsAdapter } from "nuqs/adapters/react";
import { type ReactNode, useEffect, useState } from "react";
import { I18nextProvider } from "react-i18next";
import { createQueryClient } from "@/shared/api";
import { createI18n, type Locale, registeredNamespaces, useLocale } from "@/shared/i18n";

// One i18next for the whole catalogue: slices whose stories load later join it (see createI18n).
let instance: i18n | null = null;
function storyI18n(locale: Locale) {
  instance ??= createI18n(registeredNamespaces(), locale);
  return instance;
}

/**
 * What the app's components expect around them (see app/app.tsx): TanStack Query, with a client of its own for each
 * story, translations and nuqs's URL state. The API is mocked with MSW (`parameters.msw.handlers`).
 */
export function StoryProviders({ locale, children }: { locale: Locale; children: ReactNode }) {
  // A throwaway target: leaving the catalogue never asks about changes still being saved.
  const [queryClient] = useState(() => createQueryClient(new EventTarget()));
  const [i18n] = useState(() => storyI18n(locale));
  return (
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <NuqsAdapter>
          <LocaleSync locale={locale} />
          {children}
        </NuqsAdapter>
      </I18nextProvider>
    </QueryClientProvider>
  );
}

/** Follows the language picked in the catalogue's toolbar. */
function LocaleSync({ locale }: { locale: Locale }) {
  const { locale: current, setLocale } = useLocale();
  useEffect(() => {
    if (current !== locale) setLocale(locale);
  }, [current, locale, setLocale]);
  return null;
}
