import { InlineSelect } from "@projectflare/ui";
import { commonNs, isLocale, localeNames, supportedLocales, useAppTranslation, useLocale } from "@/shared/i18n";

export function LocaleSelect() {
  const { t } = useAppTranslation(commonNs);
  const { locale, setLocale } = useLocale();
  return (
    <InlineSelect
      label={t("language")}
      value={locale}
      onChange={(event) => {
        const next = event.currentTarget.value;
        if (isLocale(next)) setLocale(next);
      }}
    >
      {supportedLocales.map((option) => (
        <option key={option} value={option}>
          {localeNames[option]}
        </option>
      ))}
    </InlineSelect>
  );
}
