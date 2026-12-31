# Turning on the cloud database (Supabase + Postgres)

The app saves every session on the device first. Once these steps are done, signed-in users' sessions
are also saved in a Postgres database hosted by Supabase, so they're backed up and can be opened on any device.
It takes about 15 minutes, and Supabase's free plan is enough for this project.

## 1. Create the project
1. Go to **supabase.com**, sign up, and click **New project**.
2. Give it a name (for example `rehab-glove`), set a **database password** (save it somewhere safe), and choose the region closest to you (for example *East US*).
3. Wait a minute or two while it sets up.

## 2. Create the tables
1. In the left menu, open **SQL Editor**, then **New query**.
2. Open `supabase/schema.sql` from this project, copy everything, paste it in, and click **Run**.
3. Check **Table Editor**: you should see two tables, `sessions` and `profiles`.

The schema turns on **row-level security**: the database itself only lets each signed-in person read and write their own rows.

## 3. Set up sign-in
1. Open **Authentication → Providers** (or *Sign In / Providers*) and make sure **Email** is enabled.
2. **Confirm email**: if it's on, new accounts must click a link in an email before signing in. For quick testing you can turn it off, then turn it back on later.
3. Open **Authentication → URL Configuration**:
   - **Site URL**: your GitHub Pages address, for example `https://yourusername.github.io/rehab-glove-app/`
   - **Redirect URLs**: add the same address, plus `http://localhost:8000` if you also run the app on your computer.

## 4. Connect the app
1. Open **Project Settings → API** (or *API Keys*).
2. Copy the **Project URL** and the **anon public** key. If your project shows new "publishable" keys, open the **Legacy API keys** tab and use the `anon` key (it starts with `eyJ`).
3. Open `web/config/cloudConfig.js` and paste them in:
   ```js
   export const SUPABASE_URL = 'https://abcdefghijkl.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
   ```
   The anon key is meant to be public, and row-level security protects the data.
   **Never** put the `service_role` key in the app.
4. Upload the changed files to your GitHub repository (**Add file → Upload files**), and wait a minute for GitHub Pages to update.

## 5. Try it
1. Open your app. The sign-in screen now shows an email and password form. Type an email and a password and click **Create account**.
2. Click **Sign in**. The pill at the top says **Backed up** once your sessions are synced.
3. Save a session, then check **Table Editor → sessions** in Supabase: a new row appears.

## Privacy and your IRB
- With cloud backup on, participant data **leaves the device** and is stored on Supabase's servers. Say so in your research plan and consent form, for example: *"Finger movement data is stored in a password-protected online database under a participant ID, not your name."*
- Use a **participant ID** (P1, P2…) as the name on the Glove tab, and an email that doesn't reveal identity if possible.
- **Deleting data after the fair:** in Supabase, open **Authentication → Users** and delete the accounts (their sessions and profiles are removed automatically), or run `delete from public.sessions;` in the SQL Editor.

## If something goes wrong
| What you see | Fix |
|---|---|
| Sign-in screen says *Cloud backup is not set up yet* (and only shows **Use on this device**) | The URL or key in `web/config/cloudConfig.js` is empty, or the updated file isn't on GitHub yet. |
| *Can't reach the cloud database from here* | No internet, or the page was opened as a file. Use your GitHub Pages link or `localhost`. |
| *Confirm your email first* | Click the link in the confirmation email, or turn off **Confirm email** while testing. |
| *permission denied for table sessions* | The tables have no access granted (newer Supabase projects don't add it automatically). Run the latest `supabase/schema.sql` again; its last lines grant access to signed-in users. |
| *Could not find the 'hand_opening' column* | Your database is from before the open-hand check. Run this once in the SQL Editor: `alter table public.sessions add column if not exists hand_opening smallint[];` |
| *Could not find the 'hand_answers' column* (or the hand questions don't save to your account) | Your database is from before the hand questions. Run `supabase/upgrade-2027-01.sql` once in the SQL Editor. |
| Pill says **Sync failed** | Read the message on the Account tab. Sessions stay safe on the device; click **Sync now** when it's fixed. A message about *row-level security* usually means the schema wasn't run. |
