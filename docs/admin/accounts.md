# Managing accounts

Administrators see a **Backoffice** link in the top bar. It opens the list of accounts.

![The backoffice](../screenshots/08-backoffice.png)

## Roles

| Role                      | Can do                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| **user**                  | create, edit and delete **their own** games                                              |
| **admin**                 | everything a user can do, plus see and edit **all** games, and help with accounts       |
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
- **Active**: switch it off to **deactivate** an account. The person can no longer sign in,
  but their games are kept. Switch it on again to reactivate the account.
- **Password**: shows whether the account has a password (*Set*) or not (*Not set*).
- **Name**: shown read-only. It can be changed through the API
  (`PATCH /api/admin/users/{id}`) but not yet in the page.

The :material-dots-vertical: menu at the end of the row has the other actions. Each opens a
small window:

- **Set username** / **Change username**: type the new username and click **Save**.
- **Set password** / **Reset password**: type the new password (at least 8 characters) and
  click **Save**. Tell the person their new password.

You cannot deactivate or demote yourself.

## Delete an account (owner)

In the :material-dots-vertical: menu, choose **Delete**, then confirm with **Delete**.
**All games owned by that account are deleted too.** To keep the games, deactivate the account
instead.
