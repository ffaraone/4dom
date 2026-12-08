import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/base/buttons/button";
import { SocialButton } from "@/components/base/buttons/social-button";
import { Input } from "@/components/base/input/input";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { LanguageSelect, ThemeSelect } from "../components/LanguageSelect";
import { Logo } from "../components/Logo";
import { UiError, errorMessage } from "../i18n/errors";

const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);
const SOCIAL = ["google", "github"] as const;
const isSocial = (p: string): p is (typeof SOCIAL)[number] => SOCIAL.includes(p as never);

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

  // the OAuth flow leaves the single-page app: a full page load, not a client-side route
  const startOAuth = (provider: string) => window.location.assign(`/api/auth/${provider}/login`);

  return (
    <div className="login relative flex min-h-screen flex-col items-center justify-center bg-primary px-4 py-12">
      <div className="absolute top-4 right-4 flex gap-1">
        <LanguageSelect />
        <ThemeSelect />
      </div>
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <Logo size="lg" />
          <h1 className="text-display-xs font-semibold text-primary">{t("login.heading")}</h1>
          <p className="text-md text-tertiary">{t("login.tagline")}</p>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-5">
          <Input
            label={t("login.identifier")}
            type="text"
            autoComplete="username"
            value={identifier}
            onChange={setIdentifier}
            isRequired
            hideRequiredIndicator
            autoFocus
          />
          <Input
            label={t("login.password")}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            isRequired
            hideRequiredIndicator
          />
          {error ? <p className="text-sm text-error-primary">{errorMessage(error)}</p> : null}
          <Button type="submit" size="lg" isLoading={busy}>
            {t("login.signIn")}
          </Button>
        </form>

        {providers.length > 0 && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm text-tertiary">
              <span className="h-px flex-1 bg-border-secondary" />
              {t("login.or")}
              <span className="h-px flex-1 bg-border-secondary" />
            </div>
            {providers.map((p) =>
              isSocial(p) ? (
                <SocialButton key={p} social={p} theme="color" onPress={() => startOAuth(p)}>
                  {t("login.continueWith", { provider: p === "github" ? "GitHub" : capitalize(p) })}
                </SocialButton>
              ) : (
                <Button key={p} color="secondary" size="lg" onPress={() => startOAuth(p)}>
                  {t("login.continueWith", { provider: capitalize(p) })}
                </Button>
              ),
            )}
          </div>
        )}

        <p className="text-center text-sm text-tertiary">{t("login.help")}</p>
      </div>
    </div>
  );
}
