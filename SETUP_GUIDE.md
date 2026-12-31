# Setup Guide (no coding needed)

This takes about 10 minutes. You need a Google account and a phone.
Everything is saved in **your own** Google account. Nobody else can see your customers.

## Step 1: Make your own copy

1. Open the template link you were given.
2. You will see a Google Sheet. Click **File → Make a copy**.
3. Give it a name (for example "My CRM") and click **Make a copy**.
4. Your copy opens in a new tab. From now on, use **this copy** only.

## Step 2: Open the script

1. In your copy, click **Extensions → Apps Script**.
2. A new tab opens with code. You don't need to change anything.

## Step 3: Deploy (turn on your data server)

1. Top right, click the blue **Deploy** button → **New deployment**.
2. Next to "Select type", click the gear icon ⚙ → **Web app**.
3. Set:
   - **Execute as:** Me
   - **Who has access:** Anyone
4. Click **Deploy**.

"Anyone" is needed so the app can reach your Sheet from your phone. Nobody can read your data without your
**connection key**, which only you can see inside your Sheet (Step 5).

## Step 4: Authorize (the "unverified app" warning)

Google asks for permission the first time. This is normal for personal scripts.

1. Click **Authorize access**, then choose your Google account.
2. You may see **"Google hasn't verified this app"**. This appears because the app is your own private copy, not a published product.
   - Click **Advanced** (small text, bottom left).
   - Click **Go to Customer CRM (unsafe)**.
3. The app asks to **see and edit this spreadsheet** and to **show dialogs in it**. It can only touch this one Sheet. Click **Allow**.
4. Copy the **Web app URL** (it ends with `/exec`). Click **Done**.

## Step 5: Connect your computer and phone

1. Go back to the Google Sheet tab and **reload** it. A new menu **Customer CRM** appears (it can take a few seconds).
2. Click **Customer CRM → Connect the app**. Approve the permissions again if asked.
3. Paste the Web app URL from Step 4 and click **Save**.
4. **This computer:** click **Open Customer CRM**.
5. **Phone:** open your Sheet in the **Google Sheets app** → tab **Connect** (at the bottom) → tap the link.
6. The first time, you'll see **"Welcome! Let's set up your CRM"**. Enter your name and company name, then tap **Set up**.

The Connect link works like a password. Don't share it or the Sheet.
Lost a phone? Menu **Customer CRM → Reset connection key**, then connect your other devices again.

## Step 6: Install the app

- **Android (Chrome):** tap ⋮ (top right) → **Add to Home screen** / **Install app**.
- **iPhone (Safari):** tap the Share button (square with arrow) → **Add to Home Screen**.
- **Computer (Chrome / Edge):** click the install icon at the right end of the address bar.

Now the app opens from an icon like a normal app. Phone and computer show the same data, because both read your Sheet.
Without internet the app shows the last copy it loaded, but you can't save until you are online again.

## What you will see

- **Bottom bar:** Home · Customers · **+ Add** · Stats · Settings.
- **+ Add → Quick Add:** type one line, for example
  `0123456789 / Tan Ah Kow / Ah Kow / NL / FB / PL / wants to clear credit cards`
  then tap **Fill in the form**. Check the form, add IC and income type if you have them, and tap **Save customer**.
- **+ Add → paste a Telegram lead:** paste the whole message of a lead bot (lines like `Name:`, `Phone:`, `Post:` and a code like `#L-12`).
  The form fills in by itself as a Marketing Lead: name → nickname, phone or WhatsApp ID → phone, post → inquiry, code → Telegram code. Check it and save.
  Older marketing leads: open the customer, tap **+ Add** under Telegram code and type only the number (`1234` becomes `#L-1234`).
  Tap a Telegram code to open that lead in the Telegram app. The bot is remembered from the first lead you paste, or set it in Settings → Lead bot.
- **Customers:** search by name, nickname, phone or Telegram code. Filter by stage, product, income type, lead source, platform, or "Has missing info".
- **Home:** who to follow up today (overdue in red), birthdays today and tomorrow, and this month's numbers.
  Tap **▶ Start Today's Follow-ups** to go through them one by one: message → WhatsApp → "Sent?" → next date → next customer.
- **Customer page:** WhatsApp (pick a template, edit, send), Log Follow-up, Edit, change stage, document checklist,
  what is still missing (with a **Request Documents** button), deals and follow-up history.
  Salary customers have a small round flag beside **Documents**: tap it to switch between the Malaysia and Singapore document list
  (edit both in Settings → Document checklists).
- **Closing a deal:** change the stage to **Closed**. A form opens: product, loan amount and rates. It shows your
  fee and commission before you save.
- **Stats:** a ring shows where the sales amount came from (tap a colour for its figures), bars show the months. Tap the wallet line for loan and fees. A dashed circle is a deal without a sales amount: tap it to add one.
- **Settings:** your name, products, lead sources, stages, document checklists, follow-up days, commission rules,
  WhatsApp templates, Google Contacts import and backup.

## Import your contacts (optional)

1. On a computer, open contacts.google.com, select the contacts, then **Export → Google CSV**.
2. In the app: **Settings → Import Google Contacts (CSV)**, choose the file.
3. Only names starting with your prefix (Settings → Follow-up days & CSV prefix) are imported. Check the preview, then tap Import.

## Keep a backup

Automatic: on a computer, open your Google Sheet and choose **Customer CRM → Weekly backup: turn on**, then allow the Google Drive permission. A backup is saved to the folder "LeadBook backups" in your Drive every Sunday; the last 8 are kept. They hold customer details: do not share that folder.

Now and then also use **Settings → Backup & restore → Download backup** and keep that file outside this Google account.
To move into a new copy of the template, tap **Restore from backup file** on its first screen.

## Optional: morning email

On a computer, open your Google Sheet and choose **Customer CRM → Daily email: turn on**. Google asks for permission to send email and to run every day; allow it.
You get one email now, then one between 8 and 9 each morning on days with something to do. Turn it off in the same menu.
