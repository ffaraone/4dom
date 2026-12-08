import { Languages, Monitor, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/base/buttons/button";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { type Theme, THEMES, useTheme } from "@/providers/theme-provider";
import type { Language } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { LANGUAGE_NAMES, SUPPORTED_LANGUAGES, matchLanguage } from "../i18n";

/** Language picker: in the top bar, and on the login page before signing in. */
export function LanguageSelect() {
  const { t, i18n } = useTranslation();
  const { setLanguage } = useAuth();
  const current = matchLanguage(i18n.language) ?? "en";
  return (
    <Dropdown.Root>
      <Button
        color="tertiary"
        size="sm"
        iconLeading={Languages}
        aria-label={t("nav.language")}
        className="language"
      >
        <span className="max-sm:hidden">{LANGUAGE_NAMES[current]}</span>
      </Button>
      <Dropdown.Popover className="w-48">
        <Dropdown.Menu
          aria-label={t("nav.language")}
          selectionMode="single"
          selectedKeys={[current]}
          onAction={(key) => void setLanguage(key as Language)}
        >
          {SUPPORTED_LANGUAGES.map((lang) => (
            <Dropdown.Item key={lang} id={lang} textValue={LANGUAGE_NAMES[lang]}>
              <span lang={lang}>{LANGUAGE_NAMES[lang]}</span>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown.Root>
  );
}

const MODE_ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

/** Light, dark, or the operating system's mode (followed live). */
export function ThemeSelect() {
  const { t } = useTranslation();
  const { theme, resolved, setTheme } = useTheme();
  return (
    <Dropdown.Root>
      <Button
        color="tertiary"
        size="sm"
        iconLeading={resolved === "dark" ? Moon : Sun}
        aria-label={t("nav.appearance")}
      />
      <Dropdown.Popover className="w-44">
        <Dropdown.Menu
          aria-label={t("nav.appearance")}
          selectionMode="single"
          selectedKeys={[theme]}
          onAction={(key) => setTheme(key as Theme)}
        >
          {THEMES.map((mode) => (
            <Dropdown.Item
              key={mode}
              id={mode}
              icon={MODE_ICONS[mode]}
              label={t(`nav.modes.${mode}`)}
            />
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown.Root>
  );
}
