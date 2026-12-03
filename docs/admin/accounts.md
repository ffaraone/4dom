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
*owner* badge, and only the owner can edit that account.

## Create an account (owner)

Fill in the form at the top of the page:

| Field                   | Notes                                                                    |
| ----------------------- | ------------------------------------------------------------------------ |
| **e-mail**              | Required. Must match the person's Google account for Google sign-in      |
| **username** (optional) | 3–50 letters, digits, dots, dashes or underscores; stored in lower case  |
| **name**                | Shown in the top bar and the list                                         |
| **role**                | `user` or `admin`                                                         |
| **password** (optional) | At least 8 characters. Leave empty for a Google-only account              |

Click **Create account**, then tell the person they can sign in. With Google sign-in, nothing
else is needed: their first login links the Google identity to the account.

## Edit an account

In the list:

- **Username**: click the value (or **set**) to change it.
- **Name**: shown read-only. It can be changed through the API (`PATCH /api/admin/users/{id}`) but not yet in the page.
- **Role**: choose `user` or `admin` (owner only).
- **Active**: untick to **deactivate** an account. The person can no longer sign in, but their
  games are kept. Tick it again to reactivate the account.
- **Password**: **set** or **reset** a password.

You cannot deactivate or demote yourself.

## Delete an account (owner)

Click **delete** and confirm. **All games owned by that account are deleted too.** To keep the
games, deactivate the account instead.
