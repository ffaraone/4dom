import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { LanguageSelect } from "../components/LanguageSelect";
import { UiError, errorMessage } from "../i18n/errors";

const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);

export function LoginPage() {
  const { t } = useTranslation();
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const [providers, setProviders] = useState<string[]>([]);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.auth
      .providers()
      .then((p) => setProviders(p.providers))
      .catch(() => setProviders([]));
  }, []);

  useEffect(() => {
    // the social login redirects back here with ?error=<code> (backend LOGIN_REDIRECT_CODES)
    const code = params.get("error");
    if (code)
      setError(
        new UiError(`login.${code}`, {
          provider: params.get("provider") ?? "",
          email: params.get("email") ?? "",
        }),
      );
  }, [params]);

  if (user) return <Navigate to="/" replace />;

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(identifier, password);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="card">
        <div className="login-head">
          <h1>4dom</h1>
          <LanguageSelect />
        </div>
        <p className="muted">{t("login.tagline")}</p>
        {providers.length > 0 && (
          <div className="providers">
            {providers.map((p) => (
              <a key={p} className="button" href={`/api/auth/${p}/login`}>
                {t("login.continueWith", { provider: capitalize(p) })}
              </a>
            ))}
            <div className="divider">{t("login.or")}</div>
          </div>
        )}
        <form onSubmit={submit}>
          <label>
            {t("login.identifier")}
            <input
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
              autoFocus
            />
          </label>
          <label>
            {t("login.password")}
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error ? <p className="error">{errorMessage(error)}</p> : null}
          <button type="submit" disabled={busy}>
            {t("login.signIn")}
          </button>
        </form>
        <p className="muted small">{t("login.help")}</p>
      </div>
    </div>
  );
}
