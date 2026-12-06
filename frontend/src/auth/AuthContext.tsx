import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "../api/client";
import type { Language, User } from "../api/types";
import { applyLanguage, matchLanguage } from "../i18n";

interface AuthValue {
  user: User | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Show the UI in `lang`; when signed in, also save it on the account. */
  setLanguage: (lang: Language) => Promise<void>;
}

/** The account's language wins over the device's once the user has chosen one. */
function adopt(user: User): User {
  const lang = matchLanguage(user.language);
  if (lang) void applyLanguage(lang);
  return user;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setUser(adopt(await api.auth.me()));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setUser(null);
      else throw e;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (identifier: string, password: string) => {
    setUser(adopt(await api.auth.login(identifier, password)));
  }, []);

  const logout = useCallback(async () => {
    await api.auth.logout();
    setUser(null);
  }, []);

  const setLanguage = useCallback(
    async (lang: Language) => {
      await applyLanguage(lang);
      if (user && user.language !== lang) setUser(await api.auth.updateMe({ language: lang }));
    },
    [user],
  );

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refresh, setLanguage }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}
