import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError } from "../api/client";
import type { Language, ReplaySettings, User, VideoSettings } from "../api/types";
import { applyLanguage, matchLanguage } from "../i18n";

interface AuthValue {
  user: User | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Show the UI in `lang`; when signed in, also save it on the account. */
  setLanguage: (lang: Language) => Promise<void>;
  /** Use `replay` at once and save it on the account shortly after (F3.3). */
  setReplay: (replay: ReplaySettings) => void;
  /** The same for the video choices (F4). */
  setVideo: (video: VideoSettings) => void;
  /** The account as the server returned it after a change (the profile, F8.12). */
  updated: (user: User) => void;
}

/** Wait this long after the last change before saving the replay or video settings. */
const SAVE_DELAY_MS = 500;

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

  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const setReplay = useCallback((replay: ReplaySettings) => {
    setUser((u) => (u ? { ...u, replay } : u));
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api.auth.updateMe({ replay }).catch((e) => console.error("saving replay settings", e));
    }, SAVE_DELAY_MS);
  }, []);
  const videoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const setVideo = useCallback((video: VideoSettings) => {
    setUser((u) => (u ? { ...u, video } : u));
    clearTimeout(videoTimer.current);
    videoTimer.current = setTimeout(() => {
      api.auth.updateMe({ video }).catch((e) => console.error("saving video settings", e));
    }, SAVE_DELAY_MS);
  }, []);
  const updated = useCallback((next: User) => setUser(next), []);
  useEffect(
    () => () => {
      clearTimeout(saveTimer.current);
      clearTimeout(videoTimer.current);
    },
    [],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        refresh,
        setLanguage,
        setReplay,
        setVideo,
        updated,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}
