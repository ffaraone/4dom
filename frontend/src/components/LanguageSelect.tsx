import { useTranslation } from "react-i18next";
import type { Language } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { LANGUAGE_NAMES, SUPPORTED_LANGUAGES, matchLanguage } from "../i18n";

/** Language picker: in the top bar, and on the login card before signing in. */
export function LanguageSelect() {
  const { t, i18n } = useTranslation();
  const { setLanguage } = useAuth();
  const current = matchLanguage(i18n.language) ?? "en";
  return (
    <select
      className="language"
      value={current}
      aria-label={t("nav.language")}
      title={t("nav.language")}
      onChange={(e) => void setLanguage(e.target.value as Language)}
    >
      {SUPPORTED_LANGUAGES.map((lang) => (
        <option key={lang} value={lang} lang={lang}>
          {LANGUAGE_NAMES[lang]}
        </option>
      ))}
    </select>
  );
}
