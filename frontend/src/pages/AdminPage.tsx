import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import type { Role, User } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { errorMessage } from "../i18n/errors";

const EMPTY = { email: "", username: "", name: "", role: "user", password: "" };
const ROLES: Role[] = ["user", "admin"];

export function AdminPage() {
  const { t } = useTranslation();
  const { user: me } = useAuth();
  const owner = me?.is_owner ?? false;
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [form, setForm] = useState(EMPTY);

  const load = () => api.admin.users().then(setUsers).catch(setError);
  useEffect(() => {
    void load();
  }, []);

  async function create(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    try {
      await api.admin.createUser({
        ...form,
        username: form.username.trim() || undefined,
        password: form.password || undefined,
      });
      setForm(EMPTY);
      void load();
    } catch (e) {
      setError(e);
    }
  }

  async function patch(u: User, data: Parameters<typeof api.admin.updateUser>[1]) {
    setError(null);
    try {
      await api.admin.updateUser(u.id, data);
      void load();
    } catch (e) {
      setError(e);
    }
  }

  async function setPassword(u: User) {
    const pw = prompt(t("admin.promptPassword", { email: u.email }));
    if (pw) await patch(u, { password: pw });
  }

  async function setUsername(u: User) {
    const name = prompt(t("admin.promptUsername", { email: u.email }), u.username ?? "");
    if (name && name.trim() !== u.username) await patch(u, { username: name.trim() });
  }

  async function remove(u: User) {
    if (!confirm(t("admin.confirmDelete", { email: u.email }))) return;
    try {
      await api.admin.deleteUser(u.id);
      void load();
    } catch (e) {
      setError(e);
    }
  }

  // the owner may edit everybody; other admins may edit themselves and plain users
  const canEdit = (u: User) => owner || u.id === me?.id || !u.is_owner;
  const roleOptions = ROLES.map((r) => (
    <option key={r} value={r}>
      {t(`admin.roles.${r}`)}
    </option>
  ));

  return (
    <div className="page">
      <h1>{t("admin.title")}</h1>
      {owner ? (
        <>
          <p className="muted">{t("admin.introOwner")}</p>
          <form className="row wrap" onSubmit={create}>
            <input
              type="email"
              placeholder={t("admin.placeholders.email")}
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <input
              placeholder={t("admin.placeholders.username")}
              pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,49}"
              title={t("admin.usernameRule")}
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
            <input
              placeholder={t("admin.placeholders.name")}
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {roleOptions}
            </select>
            <input
              type="password"
              placeholder={t("admin.placeholders.password")}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              minLength={8}
            />
            <button type="submit">{t("admin.create")}</button>
          </form>
        </>
      ) : (
        <p className="muted">{t("admin.introAdmin")}</p>
      )}
      {error ? <p className="error">{errorMessage(error)}</p> : null}
      <table className="list">
        <thead>
          <tr>
            <th>{t("admin.columns.email")}</th>
            <th>{t("admin.columns.username")}</th>
            <th>{t("admin.columns.name")}</th>
            <th>{t("admin.columns.role")}</th>
            <th>{t("admin.columns.active")}</th>
            <th>{t("admin.columns.password")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className={u.is_active ? "" : "inactive"}>
              <td>
                {u.email}
                {u.is_owner && (
                  <span className="pill" title={t("admin.ownerHint")}>
                    {t("admin.owner")}
                  </span>
                )}
              </td>
              <td>
                <button className="link" disabled={!canEdit(u)} onClick={() => setUsername(u)}>
                  {u.username ?? t("admin.set")}
                </button>
              </td>
              <td>{u.name}</td>
              <td>
                <select
                  value={u.role}
                  disabled={!owner || u.id === me?.id}
                  onChange={(e) => patch(u, { role: e.target.value as Role })}
                >
                  {roleOptions}
                </select>
              </td>
              <td>
                <input
                  type="checkbox"
                  checked={u.is_active}
                  disabled={!canEdit(u) || u.id === me?.id}
                  onChange={(e) => patch(u, { is_active: e.target.checked })}
                />
              </td>
              <td>
                <button className="link" disabled={!canEdit(u)} onClick={() => setPassword(u)}>
                  {u.has_password ? t("admin.reset") : t("admin.set")}
                </button>
              </td>
              <td>
                {owner && u.id !== me?.id && (
                  <button className="link danger" onClick={() => remove(u)}>
                    {t("common.delete")}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
