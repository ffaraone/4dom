import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useState } from "react";

/** The colour mode the user picked; "system" follows the operating system, live. */
export type Theme = "light" | "dark" | "system";
export const THEMES: Theme[] = ["light", "dark", "system"];

/** localStorage key, also read by the inline script in index.html (no flash on load). */
export const THEME_STORAGE_KEY = "4dom-theme";
const DARK_CLASS = "dark-mode";

interface ThemeContextType {
  theme: Theme;
  /** what is on screen now: the picked mode, or the OS one for "system" */
  resolved: "light" | "dark";
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (context === undefined) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
};

const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);
const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;

/** Untitled UI's theme provider: toggles `.dark-mode` on <html> (see theme.css). */
export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(saved) ? saved : "system";
  });
  const [osDark, setOsDark] = useState(systemDark);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setOsDark(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const resolved = theme === "system" ? (osDark ? "dark" : "light") : theme;

  useEffect(() => {
    document.documentElement.classList.toggle(DARK_CLASS, resolved === "dark");
    if (theme === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme, resolved]);

  return (
    <ThemeContext.Provider value={{ theme, resolved, setTheme }}>{children}</ThemeContext.Provider>
  );
};
