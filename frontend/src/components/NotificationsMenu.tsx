/**
 * The bell in the header: the user's in-app notifications (an admin published, or did not
 * publish, one of their videos). Opening it marks them as read.
 */
import { Bell, CircleCheck, CircleX } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button as AriaButton,
  Dialog as AriaDialog,
  DialogTrigger,
  Popover as AriaPopover,
} from "react-aria-components";
import { Link } from "react-router-dom";
import { PickSeal } from "./PickSeal";
import { cx } from "@/utils/cx";
import { api } from "../api/client";
import type { AppNotification, NotificationList } from "../api/types";
import { useFormat } from "../i18n/format";

/** how often the bell looks for new notifications */
const POLL_MS = 60_000;

function Item({ note }: { note: AppNotification }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const accepted = note.kind === "video_accepted";
  const picked = note.kind === "game_picked" || note.kind === "video_picked";
  const Icon = accepted ? CircleCheck : CircleX;
  const link = note.video_id
    ? `/videos/${note.video_id}`
    : note.data.game_id
      ? `/games/${note.data.game_id}`
      : null;
  const text = t(`notifications.${note.kind}`, {
    title: note.data.title ?? "",
    reason: note.data.reason ?? "",
  });
  const body = (
    <span className="flex gap-3">
      {picked ? (
        <PickSeal size="sm" className="-mt-0.5" decorative />
      ) : (
        <Icon
          className={cx(
            "mt-0.5 size-5 shrink-0",
            accepted ? "text-fg-success-primary" : "text-fg-error-primary",
          )}
          aria-hidden
        />
      )}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span
          className={cx("text-sm", note.read_at ? "text-secondary" : "font-semibold text-primary")}
        >
          {text}
        </span>
        <span className="text-xs text-tertiary">{fmt.dateTime(note.created_at)}</span>
      </span>
    </span>
  );
  return (
    <li className="border-b border-secondary last:border-0">
      {link ? (
        <Link to={link} className="block px-4 py-3 hover:bg-primary_hover">
          {body}
        </Link>
      ) : (
        <div className="px-4 py-3">{body}</div>
      )}
    </li>
  );
}

export function NotificationsMenu() {
  const { t } = useTranslation();
  const [list, setList] = useState<NotificationList | null>(null);

  const load = useCallback(() => {
    api.notifications
      .list()
      .then(setList)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  const unread = list?.unread ?? 0;
  const onOpenChange = (open: boolean) => {
    // the list keeps showing what was new until it is closed
    if (!open && unread > 0)
      api.notifications
        .markRead()
        .then(setList)
        .catch(() => undefined);
    if (open) load();
  };

  return (
    <DialogTrigger onOpenChange={onOpenChange}>
      <AriaButton
        aria-label={
          unread > 0 ? t("notifications.unread", { count: unread }) : t("notifications.title")
        }
        className="relative flex size-9 cursor-pointer items-center justify-center rounded-lg text-fg-quaternary outline-focus-ring hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-error-solid px-1 text-[10px] leading-4 font-semibold text-primary_on-brand">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </AriaButton>
      <AriaPopover
        placement="bottom right"
        className="w-80 overflow-hidden rounded-lg bg-primary shadow-lg ring-1 ring-secondary_alt"
      >
        <AriaDialog aria-label={t("notifications.title")} className="outline-none">
          <h2 className="border-b border-secondary px-4 py-3 text-sm font-semibold text-primary">
            {t("notifications.title")}
          </h2>
          {!list || list.items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-tertiary">
              {t("notifications.empty")}
            </p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {list.items.map((note) => (
                <Item key={note.id} note={note} />
              ))}
            </ul>
          )}
        </AriaDialog>
      </AriaPopover>
    </DialogTrigger>
  );
}
