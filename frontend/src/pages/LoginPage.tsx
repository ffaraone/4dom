import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";

const ERRORS: Record<string, string> = {
  not_invited: "No account exists for this e-mail. Ask an administrator to create one.",
  inactive: "This account is disabled.",
};

export function LoginPage() {
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const [providers, setProviders] = useState<string[]>([]);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.auth
      .providers()
      .then((p) => setProviders(p.providers))
      .catch(() => setProviders([]));
  }, []);

  useEffect(() => {
    const e = params.get("error");
    if (e) setError(ERRORS[e] ?? `Login failed: ${e}`);
  }, [params]);

  if (user) return <Navigate to="/" replace />;

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(identifier, password);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <div className="card">
        <h1>4dom</h1>
        <p className="muted">International domino for pairs · game authoring</p>
        {providers.length > 0 && (
          <div className="providers">
            {providers.map((p) => (
              <a key={p} className="button" href={`/api/auth/${p}/login`}>
                Continue with {p[0].toUpperCase() + p.slice(1)}
              </a>
            ))}
            <div className="divider">or</div>
          </div>
        )}
        <form onSubmit={submit}>
          <label>
            E-mail or username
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
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button type="submit" disabled={busy}>
            Sign in
          </button>
        </form>
        <p className="muted small">
          Accounts are created by the administrator in the backoffice. Sign in with the password you
          were given, or with Google / GitHub using the same e-mail.
        </p>
      </div>
    </div>
  );
}
