# LeadBook — Customer CRM (Google Sheet + standalone app)

A phone-first CRM for loan consultants. The app runs inside your own Google account:
a Google Sheet is the database, and an Apps Script web app is the screen you use on your phone.
No server, no paid APIs, no shared data.

**Status: all 5 phases built.** Customers + Quick Add, follow-ups + dashboard, WhatsApp templates + queue, closed deals + commission + stats, settings + CSV import + backup.

## How it is built (simple version)

```
Phone / computer: standalone app (GitHub Pages, installable)  ──fetch + key──>  Apps Script doPost (src/Api.js)  ──>  your Google Sheet
```

- **The app** (`docs/`, built from `src/*.html` + `web/`) is the same for everyone: https://ys-cyber96.github.io/customer-crm/
- **The data** stays in each consultant's own Sheet. Each device connects once with the link in the Sheet's **Connect** tab
  (web app URL + connection key). The key lives in Script Properties; **Reset connection key** disconnects every device.
- The web app is deployed **Execute as: Me, Access: Anyone**, so `doGet` shows no data and `doPost` refuses any request without the key.

| File | What it does |
|---|---|
| `src/Logic.js` | Pure rules: phone, IC → birthday, Quick Add, missing info, dashboard, templates, **commission engine**, stats, CSV parsing, settings checks. Used by server, browser and tests. |
| `src/Code.js` | Web app entry (`doGet`) and the first data load (`getBootstrap`). |
| `src/Db.js` | Reads/writes Sheet tabs. All writes go through `LockService`. |
| `src/Setup.js` | First-run wizard, default settings and templates. |
| `src/Customers.js` | Save customer (validation, duplicate phone check). |
| `src/FollowUps.js` | Log a follow-up (note, stage, next date). |
| `src/Templates.js` | Save / delete WhatsApp templates. |
| `src/Deals.js` | Closed Deal form: the only way a customer becomes Closed. Commission is recalculated on the server. |
| `src/Data.js` | Save settings, Google Contacts import, JSON backup / restore. |
| `src/Api.js`, `src/Connect.html` | JSON API for the standalone app, Sheet menu, Connect dialog and tab. |
| `src/WeeklyBackup.js` | Weekly backup file in the owner's Google Drive (Sheet menu → Weekly backup). Runs from a weekly trigger, not from the web app. |
| `src/DailyEmail.js` | Morning email to the Sheet owner (Sheet menu → Daily email). Runs from a daily trigger, not from the web app. |
| `web/` | Standalone-only parts: \`google.script.run\` over fetch, connect screen, offline copy, service worker, manifest. |
| `docs/` | **Generated** standalone app served by GitHub Pages. Don't edit by hand. |
| `src/Index.html`, `Styles.html`, `App.html` | The UI. |
| `src/LogicClient.html` | **Generated** from `Logic.js` by `npm run build`. Don't edit it. |
| `manifest/appsscript.json` | The real manifest. The build copies it to `src/`. |
| `tests/` | Unit tests (`npm test`, Node's built-in runner, no installs). |
| `dev/` | Local previews with fake data: `npm run preview` (Apps Script look, :5179) and `node dev/standalone-server.js` (standalone app, http://localhost:5180/?mock, key `testkey`). |

## One-time developer setup

1. Install Node.js 18+ and clasp:
   ```powershell
   npm install -g @google/clasp
   ```
2. Turn on the Apps Script API: open https://script.google.com/home/usersettings and switch **Google Apps Script API** on.
3. Log in:
   ```powershell
   clasp login
   ```
4. In this folder, create a new Google Sheet with a bound script:
   ```powershell
   clasp create --type sheets --title "Customer CRM" --rootDir src
   ```
   (clasp 3.x: if `create` is unknown, use `clasp create-script` with the same options.)
   This prints a link to the new Google Sheet. It may overwrite `src/appsscript.json`; the next step restores it.
5. Upload the code:
   ```powershell
   npm run push
   ```
   This builds, runs the tests, then `clasp push`. If the tests fail, nothing is uploaded.

## Deploy

1. Apps Script: `npm run push`, then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**
   (or `clasp create-deployment -i <deploymentId>`). Access must be **Anyone**, Execute as **Me** (set in `manifest/appsscript.json`).
   **Permissions:** the web app runs as the owner. If a new version needs a permission the owner has not granted yet, every device can lose
   its connection. Push first, let the owner use the new item in the Sheet menu (Google asks for the permission there), then make the new version.
   The daily email (send mail, triggers) and the weekly backup (Google Drive) are not needed by the web app: leave `DailyEmail.js` and `WeeklyBackup.js`
   out of the pushed files when making a version, then push everything again so the Sheet menu has them.
2. App: `npm run build` regenerates `docs/`; commit and push. GitHub Pages serves `main` / `docs`.
3. Connecting devices: see `SETUP_GUIDE.md` Step 5.

## Data rules

- Phone stored as `60XXXXXXXXX`; unique (duplicate → "Customer already exists" and the app opens that customer).
- Birthday comes from the IC's first 6 digits (YY > current year's two digits → 19YY, else 20YY).
- Dates are stored as `YYYY-MM-DD` text in the Sheet and shown as DD/MM/YYYY in the app.
- All cells are plain text, so Sheets never changes phone/IC numbers.
- Final stages (Not Eligible, Customer Handling Themself, Rejected, Closed) clear the next follow-up date.
- Final stages can have a `contact_again_date` (after a closed deal it is called "Check back", 6 months by default): on that day the customer is on Home and in the daily email again.
- Only the Closed Deal form can set the Closed stage, so every Closed customer has a deal row.
- Commission rules live in Settings → Commission rules. The spec's test cases are in `tests/commission.test.js` and must pass.
- You can read the Sheet freely. Avoid editing the `id` column or the header row by hand.

## Moving to a new version of the template

1. Old copy: **Settings → Backup & restore → Download backup**.
2. Make a copy of the new template, deploy it (see SETUP_GUIDE.md).
3. On the first screen tap **Restore from backup file** and pick the file.

## Known limits

- Saving needs internet. The app opens from the last copy it loaded and checks the Sheet in the background; offline, it stays on that copy (stored on that device; **Disconnect this device** in Settings removes it).
- Each save is a round trip to Google (about 1–2 seconds). Search and filters run on the device, so they are instant.
- Anyone with the Connect link can read and change the data. Keep the Sheet private; use **Reset connection key** if a device is lost.
