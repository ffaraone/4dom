# Managing accounts

Administrators see a **Backoffice** link in the top bar. It opens the list of accounts.

![The backoffice](../screenshots/08-backoffice.png)

## Roles

| Role                      | Can do                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| **user**                  | create games, share and publish them (see [Sharing a game](../sharing/share.md))        |
| **admin**                 | everything a user can do, plus see **all** games and videos (read-only), [moderate](#moderation) and help with accounts |
| **owner** (initial admin) | everything an admin can do, plus **create**, **delete** and **change the role** of accounts |

The **owner** is the administrator created when 4dom is installed. It is marked with an
*Owner* badge, and only the owner can edit that account. Your own account is marked *you*.

## Create an account (owner)

Click **New user** at the top right of the page and fill in the window that opens:

| Field                   | Notes                                                                    |
| ----------------------- | ------------------------------------------------------------------------ |
| **E-mail**              | Required. Must match the person's Google account for Google sign-in      |
| **Name**                | Required. Shown in the account menu and the list                         |
| **Username** (optional) | 3–50 letters, digits, dots, dashes or underscores; stored in lower case  |
| **Role**                | *User* or *Admin*                                                        |
| **Password** (optional) | At least 8 characters. Leave empty for a Google-only account              |

![The New user window](../screenshots/11-new-user.png)

Click **Create account**, then tell the person they can sign in. With Google sign-in, nothing
else is needed: their first login links the Google identity to the account.

## Edit an account

In the list:

- **Role**: choose *User* or *Admin* (owner only).
- **Active**: switch it off to **block** an account. The person can no longer sign in, and
  the games they own, with those games' videos, are hidden from everyone but administrators.
  The people they shared them with lose access too, and the ratings of those games and videos
  stop counting, also for their editors. Nothing is deleted: switch it on again and everything
  is back. Games they only edit stay
  where they are, and the ratings they gave keep counting. Administrators cannot be blocked:
  change their role to *User* first (owner only).
- **Password**: shows whether the account has a password (*Set*) or not (*Not set*).
- **Last login**: when the person last signed in, from which IP address and, roughly, from
  where (city, region and country), or *Never*. Only administrators see it; the person does
  not, and it is never on profiles. Only the last login is kept.
- **Name**: shown read-only. It can be changed through the API
  (`PATCH /api/admin/users/{id}`) but not yet in the page.

The :material-dots-vertical: menu at the end of the row has the other actions. Each opens a
small window:

- **Set username** / **Change username**: type the new username and click **Save**.
- **Set password** / **Reset password**: type the new password (at least 8 characters) and
  click **Save**. Tell the person their new password.

You cannot block or demote yourself.

## Moderation {#moderation}

Administrators see every game and video, read-only, without being added: **All games** on the
**Games** page lists them all. They **never change** a game: not its setup, moves, title,
description, display, shares or videos. They moderate:

- **Unpublish a game**: open it and click **Unpublish**. The game becomes private; its owner
  can publish it again.
- **Delete a game**: in its :material-dots-vertical: menu on the **Games** page.
- **Unpublish or delete a video**: in the video's menu.
- **Review videos**: **Videos to review**, above the accounts, lists the requests to publish a
  video, oldest first. Watch each one, then click **Publish**, or **Reject** and write the
  reason. The game's owner is notified either way. See
  [Publish a video](../sharing/publish.md#publish-a-video).
- **Block a user**: switch **Active** off (see above).

## Where the places come from

The place of a login comes from a database of IP addresses kept on the server
([DB-IP](https://db-ip.com) Lite, credited under the list). The address is never sent to
another service. It is approximate, often the internet provider's city, and empty for local
networks or when the server has no such database.

## Delete an account (owner)

In the :material-dots-vertical: menu, choose **Delete**, then confirm with **Delete**.
**All games owned by that account are deleted too.** To keep the games, block the account
instead.
