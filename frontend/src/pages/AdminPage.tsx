import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import type { User } from "../api/types";
import { useAuth } from "../auth/AuthContext";

const EMPTY = { email: "", username: "", name: "", role: "user", password: "" };

export function AdminPage() {
  const { user: me } = useAuth();
  const owner = me?.is_owner ?? false;
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);

  const load = () =>
    api.admin
      .users()
      .then(setUsers)
      .catch((e) => setError(e.message));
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
      setError((e as Error).message);
    }
  }

  async function patch(u: User, data: Parameters<typeof api.admin.updateUser>[1]) {
    setError(null);
    try {
      await api.admin.updateUser(u.id, data);
      void load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function setPassword(u: User) {
    const pw = prompt(`New password for ${u.email} (min 8 characters)`);
    if (pw) await patch(u, { password: pw });
  }

  async function setUsername(u: User) {
    const name = prompt(`Username for ${u.email} (3-50 letters, digits, . _ -)`, u.username ?? "");
    if (name && name.trim() !== u.username) await patch(u, { username: name.trim() });
  }

  async function remove(u: User) {
    if (!confirm(`Delete ${u.email}? Their games will be deleted too.`)) return;
    await api.admin.deleteUser(u.id);
    void load();
  }

  // the owner may edit everybody; other admins may edit themselves and plain users
  const canEdit = (u: User) => owner || u.id === me?.id || !u.is_owner;

  return (
    <div className="page">
      <h1>Backoffice · accounts</h1>
      {owner ? (
        <>
          <p className="muted">
            Create an account with the person&apos;s e-mail. They sign in with the password you set,
            with an optional username instead of the e-mail, or with Google / GitHub on the same
            e-mail.
          </p>
          <form className="row wrap" onSubmit={create}>
            <input
              type="email"
              placeholder="e-mail"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <input
              placeholder="username (optional)"
              pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,49}"
              title="3-50 letters, digits, dots, dashes or underscores"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
            <input
              placeholder="name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="user">user</option>
              <option value="admin">admin</option>
            </select>
            <input
              type="password"
              placeholder="password (optional)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              minLength={8}
            />
            <button type="submit">Create account</button>
          </form>
        </>
      ) : (
        <p className="muted">
          Only the initial administrator can add, promote or delete accounts. You can reset
          passwords, usernames and names, and deactivate users.
        </p>
      )}
      {error && <p className="error">{error}</p>}
      <table className="list">
        <thead>
          <tr>
            <th>E-mail</th>
            <th>Username</th>
            <th>Name</th>
            <th>Role</th>
            <th>Active</th>
            <th>Password</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className={u.is_active ? "" : "inactive"}>
              <td>
                {u.email}
                {u.is_owner && (
                  <span className="pill" title="initial administrator">
                    owner
                  </span>
                )}
              </td>
              <td>
                <button className="link" disabled={!canEdit(u)} onClick={() => setUsername(u)}>
                  {u.username ?? "set"}
                </button>
              </td>
              <td>{u.name}</td>
              <td>
                <select
                  value={u.role}
                  disabled={!owner || u.id === me?.id}
                  onChange={(e) => patch(u, { role: e.target.value as User["role"] })}
                >
                  <option value="user">user</option>
                  <option value="admin">admin</option>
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
                  {u.has_password ? "reset" : "set"}
                </button>
              </td>
              <td>
                {owner && u.id !== me?.id && (
                  <button className="link danger" onClick={() => remove(u)}>
                    delete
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
