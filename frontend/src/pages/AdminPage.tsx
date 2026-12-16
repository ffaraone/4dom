import { AtSign, KeyRound, Trash2, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Table, TableCard } from "@/components/application/table/table";
import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Dropdown } from "@/components/base/dropdown/dropdown";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { Toggle } from "@/components/base/toggle/toggle";
import { api } from "../api/client";
import type { AdminUser, Role, User } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { AppModal, ConfirmDialog } from "../components/AppModal";
import { Page, PageHeader } from "../components/PageHeader";
import { errorMessage } from "../i18n/errors";
import { UserAvatar } from "../components/UserAvatar";
import { ReviewsPanel } from "../components/ReviewsPanel";
import { Place } from "../components/CountryFlag";
import { useFormat } from "../i18n/format";

const ROLES: Role[] = ["user", "admin"];
const USERNAME_PATTERN = "[A-Za-z0-9][A-Za-z0-9._\\-]{2,49}";

/** The field a modal edits on an existing account. */
type Editing = { user: User; field: "username" | "password" } | null;

export function AdminPage() {
  const { t } = useTranslation();
  const { user: me } = useAuth();
  const fmt = useFormat();
  const owner = me?.is_owner ?? false;
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<User | null>(null);

  const load = () => api.admin.users().then(setUsers).catch(setError);
  useEffect(() => {
    void load();
  }, []);

  async function patch(u: User, data: Parameters<typeof api.admin.updateUser>[1]) {
    setError(null);
    try {
      await api.admin.updateUser(u.id, data);
      void load();
    } catch (e) {
      setError(e);
    }
  }

  async function remove(u: User) {
    setError(null);
    try {
      await api.admin.deleteUser(u.id);
      void load();
    } catch (e) {
      setError(e);
    }
  }

  // the owner may edit everybody; other admins may edit themselves and plain users
  const canEdit = (u: User) => owner || u.id === me?.id || !u.is_owner;
  const roleOptions = ROLES.map((r) => ({ value: r, label: t(`admin.roles.${r}`) }));

  return (
    <Page>
      <PageHeader
        title={t("admin.title")}
        description={owner ? t("admin.introOwner") : t("admin.introAdmin")}
        actions={
          owner && (
            <Button iconLeading={UserPlus} size="md" onPress={() => setCreating(true)}>
              {t("admin.newUser")}
            </Button>
          )
        }
      />
      {error ? <p className="text-sm text-error-primary">{errorMessage(error)}</p> : null}

      <ReviewsPanel />

      <TableCard.Root size="sm">
        <TableCard.Header
          title={t("admin.accounts")}
          badge={t("admin.count", { count: users.length })}
          description={`${t("admin.blockedHint")} ${t("admin.importExportHint")}`}
        />
        <Table aria-label={t("admin.accounts")} className="list">
          <Table.Header>
            <Table.Head id="user" isRowHeader label={t("admin.columns.user")} />
            <Table.Head
              id="username"
              label={t("admin.columns.username")}
              className="max-md:hidden"
            />
            <Table.Head id="role" label={t("admin.columns.role")} />
            <Table.Head id="active" label={t("admin.columns.active")} />
            <Table.Head id="importExport" label={t("admin.columns.importExport")} />
            <Table.Head
              id="password"
              label={t("admin.columns.password")}
              className="max-lg:hidden"
            />
            <Table.Head
              id="lastLogin"
              label={t("admin.columns.lastLogin")}
              className="max-xl:hidden"
            />
            <Table.Head id="actions" aria-label={t("common.actions")} />
          </Table.Header>
          <Table.Body items={users}>
            {(u) => (
              <Table.Row id={u.id} className={u.is_active ? "" : "opacity-50"}>
                <Table.Cell>
                  <div className="flex items-center gap-3">
                    <UserAvatar user={u} size="md" />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-medium text-primary">
                        <span className="truncate">{u.name}</span>
                        {u.is_owner && (
                          <span title={t("admin.ownerHint")}>
                            <Badge type="pill-color" color="brand" size="sm">
                              {t("admin.owner")}
                            </Badge>
                          </span>
                        )}
                        {u.id === me?.id && (
                          <Badge type="pill-color" color="gray" size="sm">
                            {t("admin.you")}
                          </Badge>
                        )}
                      </p>
                      <p className="truncate text-sm text-tertiary">{u.email}</p>
                    </div>
                  </div>
                </Table.Cell>
                <Table.Cell className="max-md:hidden">
                  {u.username ?? <span className="text-quaternary">—</span>}
                </Table.Cell>
                <Table.Cell>
                  <NativeSelect
                    size="sm"
                    aria-label={t("admin.columns.role")}
                    className="w-40"
                    value={u.role}
                    disabled={!owner || u.id === me?.id}
                    options={roleOptions}
                    onChange={(e) => patch(u, { role: e.target.value as Role })}
                  />
                </Table.Cell>
                <Table.Cell>
                  <Toggle
                    aria-label={t("admin.columns.active")}
                    isSelected={u.is_active}
                    // an admin is never blocked: make them a user first
                    isDisabled={
                      !canEdit(u) || u.id === me?.id || (u.role === "admin" && u.is_active)
                    }
                    onChange={(on) => patch(u, { is_active: on })}
                  />
                </Table.Cell>
                <Table.Cell>
                  <Toggle
                    aria-label={t("admin.columns.importExport")}
                    // admins always import and export
                    isSelected={u.role === "admin" || u.can_import_export}
                    isDisabled={!canEdit(u) || u.role === "admin"}
                    onChange={(on) => patch(u, { can_import_export: on })}
                  />
                </Table.Cell>
                <Table.Cell className="max-lg:hidden">
                  <Badge type="pill-color" color={u.has_password ? "success" : "gray"} size="sm">
                    {u.has_password ? t("admin.passwordSet") : t("admin.passwordNone")}
                  </Badge>
                </Table.Cell>
                <Table.Cell className="max-xl:hidden">
                  <LastLogin user={u} dateTime={fmt.dateTime} />
                </Table.Cell>
                <Table.Cell className="w-12 px-4">
                  <Dropdown.Root>
                    <Dropdown.DotsButton aria-label={t("common.actions")} />
                    <Dropdown.Popover className="w-min">
                      <Dropdown.Menu
                        aria-label={t("common.actions")}
                        disabledKeys={canEdit(u) ? [] : ["username", "password"]}
                        onAction={(key) =>
                          key === "delete"
                            ? setDeleting(u)
                            : setEditing({ user: u, field: key as "username" | "password" })
                        }
                      >
                        <Dropdown.Item
                          id="username"
                          icon={AtSign}
                          label={u.username ? t("admin.changeUsername") : t("admin.setUsername")}
                        />
                        <Dropdown.Item
                          id="password"
                          icon={KeyRound}
                          label={u.has_password ? t("admin.resetPassword") : t("admin.setPassword")}
                        />
                        {owner && u.id !== me?.id ? (
                          <Dropdown.Item id="delete" icon={Trash2} label={t("common.delete")} />
                        ) : null}
                      </Dropdown.Menu>
                    </Dropdown.Popover>
                  </Dropdown.Root>
                </Table.Cell>
              </Table.Row>
            )}
          </Table.Body>
        </Table>
      </TableCard.Root>

      <p className="text-xs text-tertiary">
        <Trans
          i18nKey="admin.geoipCredit"
          components={{
            a: (
              <a
                href="https://db-ip.com"
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-secondary"
              />
            ),
          }}
        />
      </p>

      <NewUserModal isOpen={creating} onClose={() => setCreating(false)} onCreated={load} />
      <EditFieldModal editing={editing} onClose={() => setEditing(null)} onSaved={load} />
      <ConfirmDialog
        question={
          deleting && {
            title: t("admin.deleteTitle"),
            message: t("admin.confirmDelete", { email: deleting.email }),
            confirm: t("common.delete"),
            icon: Trash2,
          }
        }
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await remove(deleting);
        }}
      />
    </Page>
  );
}

const EMPTY = { email: "", username: "", name: "", role: "user" as Role, password: "" };

/** Create an account (owner only). */
function NewUserModal({
  isOpen,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const set = (patch: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...patch }));

  const close = () => {
    setForm(EMPTY);
    setError(null);
    onClose();
  };

  async function create() {
    setBusy(true);
    setError(null);
    try {
      await api.admin.createUser({
        ...form,
        username: form.username.trim() || undefined,
        password: form.password || undefined,
      });
      onCreated();
      close();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppModal
      isOpen={isOpen}
      onClose={close}
      title={t("admin.newUser")}
      description={t("admin.newUserHelp")}
      icon={UserPlus}
      submitLabel={t("admin.create")}
      onSubmit={create}
      busy={busy}
      error={error}
    >
      <Input
        label={t("admin.labels.email")}
        type="email"
        isRequired
        autoFocus
        value={form.email}
        onChange={(email) => set({ email })}
      />
      <Input
        label={t("admin.labels.name")}
        isRequired
        value={form.name}
        onChange={(name) => set({ name })}
      />
      <Input
        label={t("admin.labels.username")}
        hint={t("admin.usernameRule")}
        pattern={USERNAME_PATTERN}
        value={form.username}
        onChange={(username) => set({ username })}
      />
      <NativeSelect
        label={t("admin.labels.role")}
        value={form.role}
        options={ROLES.map((r) => ({ value: r, label: t(`admin.roles.${r}`) }))}
        onChange={(e) => set({ role: e.target.value as Role })}
      />
      <Input
        label={t("admin.labels.password")}
        hint={t("admin.passwordHint")}
        type="password"
        autoComplete="new-password"
        minLength={8}
        value={form.password}
        onChange={(password) => set({ password })}
      />
    </AppModal>
  );
}

/** Change the username, or set a new password, of an existing account. */
function EditFieldModal({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [shown, setShown] = useState(editing);

  // a new account to edit: start from its current value (kept while the modal fades out)
  if (editing && editing !== shown) {
    setShown(editing);
    setValue(editing.field === "username" ? (editing.user.username ?? "") : "");
    setError(null);
  }
  const user = shown?.user;
  const isPassword = shown?.field === "password";

  async function save() {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      await api.admin.updateUser(
        user.id,
        isPassword ? { password: value } : { username: value.trim() },
      );
      onSaved();
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppModal
      isOpen={editing !== null}
      onClose={onClose}
      title={isPassword ? t("admin.passwordTitle") : t("admin.usernameTitle")}
      description={
        user &&
        (isPassword
          ? t("admin.promptPassword", { email: user.email })
          : t("admin.promptUsername", { email: user.email }))
      }
      icon={isPassword ? KeyRound : AtSign}
      submitLabel={t("common.save")}
      submitDisabled={!value.trim() || (!isPassword && value.trim() === user?.username)}
      onSubmit={save}
      busy={busy}
      error={error}
    >
      {isPassword ? (
        <Input
          key="password"
          label={t("admin.labels.password")}
          type="password"
          autoComplete="new-password"
          minLength={8}
          isRequired
          autoFocus
          value={value}
          onChange={setValue}
        />
      ) : (
        <Input
          key="username"
          label={t("admin.labels.username")}
          hint={t("admin.usernameRule")}
          pattern={USERNAME_PATTERN}
          isRequired
          autoFocus
          value={value}
          onChange={setValue}
        />
      )}
    </AppModal>
  );
}

/** When and from where someone last signed in (admins only; the place is approximate). */
function LastLogin({ user, dateTime }: { user: AdminUser; dateTime: (d: string) => string }) {
  const { t } = useTranslation();
  if (!user.last_login_at) return <span className="text-tertiary">{t("admin.neverLoggedIn")}</span>;
  const city = [user.last_login_city, user.last_login_region].filter(Boolean).join(", ") || null;
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-primary">{dateTime(user.last_login_at)}</span>
      <Place city={city} country={user.last_login_country} className="text-tertiary" />
      {user.last_login_ip && (
        <span className="truncate font-mono text-xs text-quaternary">{user.last_login_ip}</span>
      )}
    </div>
  );
}
