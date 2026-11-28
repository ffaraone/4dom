import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import type { User } from "../api/types";
import { useAuth } from "../auth/AuthContext";

export function AdminPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ email: "", name: "", role: "user", password: "" });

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
      await api.admin.createUser({ ...form, password: form.password || undefined });
      setForm({ email: "", name: "", role: "user", password: "" });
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

  async function remove(u: User) {
    if (!confirm(`Delete ${u.email}? Their games will be deleted too.`)) return;
    await api.admin.deleteUser(u.id);
    void load();
  }

  return (
    <div className="page">
      <h1>Backoffice · accounts</h1>
      <p className="muted">
        Create an account with the e-mail the person uses with Google or GitHub; they can then sign
        in with that provider. A password is optional.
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
      {error && <p className="error">{error}</p>}
      <table className="list">
        <thead>
          <tr>
            <th>E-mail</th>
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
              <td>{u.email}</td>
              <td>{u.name}</td>
              <td>
                <select
                  value={u.role}
                  disabled={u.id === me?.id}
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
                  disabled={u.id === me?.id}
                  onChange={(e) => patch(u, { is_active: e.target.checked })}
                />
              </td>
              <td>
                <button className="link" onClick={() => setPassword(u)}>
                  {u.has_password ? "reset" : "set"}
                </button>
              </td>
              <td>
                {u.id !== me?.id && (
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
