# Our Sweet Year 🍓🐰

A shared accomplishment cake and one goal for 2027, with an email reminder on
January 1, 2028. Data lives in your Google account.

## One-time setup

Do this on a computer.

First, put the website on Vercel:

1. Sign in at <https://vercel.com> with GitHub.
2. **Add New → Project**, then import `our-sweet-year`. If it isn't listed, use
   the option to adjust GitHub app permissions and allow this repository.
3. Set **Framework Preset** to **Other**, leave the build settings empty and
   click **Deploy**.
4. Copy the project's production domain (ends in `.vercel.app`). This is your
   `SITE_URL` below.

Vercel redeploys automatically whenever you commit to `main`.

1. Open <https://script.google.com>, click **New project**, and replace the
   contents of `Code.gs` with [`apps-script/Code.gs`](apps-script/Code.gs).
2. **Time zone:** in **Project Settings** (⚙️), tick *Show "appsscript.json"
   manifest file*, then in the editor set `"timeZone"` (for example
   `"Asia/Manila"`).
3. In **Project Settings → Script Properties**, add:

   | Property | Value |
   | --- | --- |
   | `PASSCODE` | your shared secret, 6+ characters (longer is safer; don't use `strawberry`) |
   | `EMAILS` | email addresses, separated by commas |
   | `SITE_URL` | the website address |
   | `NAMES` | optional, e.g. `Sam & Alex` |
   | `LOVE_NOTE` | optional message shown at the top |

4. In the editor choose the `setup` function and click **Run**. Allow access.
   If Google says the app is unverified, choose **Advanced → Go to project**
   (it is your own script).
5. Run `sendTestEmail` and check the inbox (and spam). It emails everyone in
   `EMAILS`, so to keep the surprise, list only yourself first and add her after.
6. **Deploy → New deployment → Web app**. Set *Execute as* **Me** and
   *Who has access* **Anyone**. Copy the URL ending in `/exec`.
7. On GitHub, edit `config.js`, paste that URL between the quotes and commit.
   Vercel updates the site automatically.

Open the site, enter the passcode, then use your phone's **Add to Home Screen**.

## Good to know

- Keep the Apps Script project, the "Our Sweet Year" spreadsheet and the photo
  folder. Deleting them or the daily trigger stops the site or the reminder.
- The reminder is sent once, on the morning of January 1, 2028, if a goal is
  saved. The goal is locked from that day.
- After ten wrong passcodes the site locks for 15 minutes.
- If you change `Code.gs` later, use **Deploy → Manage deployments → Edit →
  New version**, so the URL stays the same.

## Development

```sh
node --test test/*.test.js   # back end tests
node test/dev-server.js      # preview at http://localhost:8080, passcode: strawberry
```
